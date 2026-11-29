//! Join deployment artifacts, registry slots and account membership without using payload contents.
use crate::{
    account::{self, Account, Check, Client, Fragment, Membership},
    deployment::{self, Owner, Warning, regular},
    descriptor::{Domain, valid_id},
    local,
    registry::{self, COLLECTIONS, Collection, Scope, State, Witness},
};
use clap::ValueEnum;
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, ValueEnum, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Keybindings,
    Zim,
    Mcp,
    ConfigFiles,
}

impl Kind {
    fn of(c: Collection) -> Self {
        match c.domain {
            Domain::KeyConsumer | Domain::KeyProvider => Self::Keybindings,
            Domain::Zim => Self::Zim,
            Domain::McpConsumer | Domain::McpProvider => Self::Mcp,
            Domain::FileConsumer | Domain::FileProvider => Self::ConfigFiles,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Keybindings => "keybindings",
            Self::Zim => "zim",
            Self::Mcp => "mcp",
            Self::ConfigFiles => "config-files",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Identity {
    Exact,
    Lead,
    Unknown,
}
impl Identity {
    fn name(self) -> &'static str {
        match self {
            Self::Exact => "exact",
            Self::Lead => "lead",
            Self::Unknown => "unknown",
        }
    }
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Rung {
    Payload,
    Offer,
    Registered,
    Taken,
}
impl Rung {
    fn name(self) -> &'static str {
        match self {
            Self::Payload => "payload",
            Self::Offer => "offer",
            Self::Registered => "registered",
            Self::Taken => "taken",
        }
    }
}

#[derive(Clone, Serialize)]
struct Offer {
    id: Option<String>,
    path: PathBuf,
    valid: bool,
    audience: Option<Scope>,
}

#[derive(Clone, Serialize)]
struct Registration {
    scope: Scope,
    id: String,
    effective_state: State,
    effective: bool,
    complete: bool,
    path: PathBuf,
    layer: usize,
    root: PathBuf,
    winner: PathBuf,
    slot_disabled: bool,
}

#[derive(Serialize)]
struct Row {
    kind: Kind,
    collection: &'static str,
    id: Option<String>,
    identity: Identity,
    owner: Option<Owner>,
    payload: Vec<PathBuf>,
    offer: Option<Offer>,
    registered: Vec<Registration>,
    registry_complete: bool,
    taken: Check,
    fragments: Vec<Fragment>,
    membership: Vec<Membership>,
    rungs: Vec<Rung>,
    proof: PathBuf,
}

impl Row {
    fn new(c: Collection, id: Option<String>, identity: Identity, owner: Option<&Owner>) -> Self {
        Self {
            kind: Kind::of(c),
            collection: c.path,
            id,
            identity,
            owner: owner.cloned(),
            payload: Vec::new(),
            offer: None,
            registered: Vec::new(),
            registry_complete: true,
            taken: Check::Unchecked,
            fragments: Vec::new(),
            membership: Vec::new(),
            rungs: Vec::new(),
            proof: PathBuf::new(),
        }
    }

    fn finish(&mut self, clients: &[Client]) {
        if let Some(path) = self.payload.first() {
            self.rungs.push(Rung::Payload);
            self.proof.clone_from(path);
        }
        if let Some(offer) = &self.offer {
            self.rungs.push(Rung::Offer);
            self.proof.clone_from(&offer.path);
        }
        if let Some(reg) = self.registered.iter().find(|r| r.effective).or_else(|| self.registered.last()) {
            self.rungs.push(Rung::Registered);
            self.proof.clone_from(&reg.path);
        }
        let taken = if !self.fragments.is_empty() {
            self.taken = summarize(self.fragments.iter().map(|f| f.check));
            self.fragments.iter().flat_map(|f| &f.slots).find(|s| s.check == Check::Taken).map(|s| &s.path)
        } else if self.collection == "configs/mcp/providers.d" {
            self.membership = self
                .id
                .as_deref()
                .filter(|_| !self.payload.is_empty() || self.offer.as_ref().is_some_and(|o| o.valid))
                .map(|id| clients.iter().map(|c| c.membership(id, self.identity == Identity::Lead)).collect())
                .unwrap_or_default();
            self.taken = match self.identity {
                Identity::Lead => Check::Lead,
                Identity::Unknown => Check::Unknown,
                Identity::Exact if self.membership.is_empty() => Check::Unknown,
                Identity::Exact => summarize(self.membership.iter().map(|m| m.check)),
            };
            self.membership.iter().find(|m| m.check == Check::Taken).map(|m| &m.path)
        } else {
            None
        };
        if let Some(path) = taken {
            self.rungs.push(Rung::Taken);
            self.proof.clone_from(path);
        }
    }

    fn registry_label(&self) -> &'static str {
        if !self.registry_complete {
            "unknown (incomplete)"
        } else if self.registered.is_empty() {
            "unregistered"
        } else {
            "registered"
        }
    }
}

fn summarize(checks: impl Iterator<Item = Check>) -> Check {
    let mut result = Check::Unchecked;
    for check in checks {
        result = match (result, check) {
            (_, Check::Taken) => return Check::Taken,
            (Check::Unknown, _) | (_, Check::Unknown) => Check::Unknown,
            (Check::Different, _) | (_, Check::Different) => Check::Different,
            (_, Check::NotListed) => Check::NotListed,
            (prior, _) => prior,
        };
    }
    result
}

fn audience(value: &Value) -> Option<Scope> {
    match value.as_str() {
        Some("user") => Some(Scope::User),
        Some("system") => Some(Scope::System),
        _ => None,
    }
}

// Locators from descriptors, not client configuration or MCP record values.
// Bind only literal selectors; no environment expansion or cwd fallback.
fn literal_source(selector: &Value, descriptor: &Path) -> Option<PathBuf> {
    if let Some(path) = selector["path"].as_str() {
        return Path::new(path).is_absolute().then(|| path.into());
    }
    let relative = Path::new(selector["relative"].as_str()?);
    if relative.is_absolute() {
        return None;
    }
    let physical = fs::canonicalize(descriptor).ok()?;
    let base = physical.parent()?;
    let path = local::normalize(&base.join(relative));
    path.starts_with(base).then_some(path)
}

#[derive(Default)]
struct Inventory {
    rows: Vec<Row>,
    warnings: Vec<Warning>,
}

impl Inventory {
    fn descriptor(&mut self, c: Collection, owner: &Owner, path: PathBuf, fallback_id: Option<String>, scope: Option<Scope>, account: &Account) -> Vec<Row> {
        let raw = match local::json::<Value>(&path) {
            Ok(value) => value,
            Err(e) if e.kind() == io::ErrorKind::NotFound && fs::symlink_metadata(&path).is_err_and(|e| e.kind() == io::ErrorKind::NotFound) => {
                return Vec::new();
            }
            Err(_) => {
                self.warnings.push(Warning {
                    path: path.clone(),
                    issue: "descriptor unreadable or invalid JSON",
                });
                Value::Null
            }
        };
        let declared = c.domain.id(&raw);
        let valid = c.domain.valid(&raw)
            && fallback_id.as_ref().is_none_or(|id| declared == Some(id))
            && scope.is_none_or(|scope| c.domain.scope(&raw) == Some(scope.name()));
        let id = declared.map(str::to_owned).or(fallback_id);
        let offer = Offer {
            id: id.clone(),
            path,
            valid,
            audience: scope.or_else(|| audience(&raw["audience"])),
        };
        if c.domain == Domain::McpProvider && valid {
            return raw["records"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|r| {
                    let mut row = Row::new(c, r["id"].as_str().map(str::to_owned), Identity::Exact, Some(owner));
                    row.payload.extend(literal_source(&r["source"], &offer.path).filter(|p| regular(p)));
                    row.offer = Some(offer.clone());
                    row
                })
                .collect();
        }
        let identity = if id.is_some() { Identity::Exact } else { Identity::Unknown };
        let mut row = Row::new(c, id, identity, Some(owner));
        if valid {
            match c.domain {
                Domain::Zim => {
                    for f in raw["fragments"].as_array().into_iter().flatten() {
                        if let (Some(channel), Some(name), Some(path)) = (f["channel"].as_str(), f["name"].as_str(), f["path"].as_str()) {
                            let path = Path::new(path);
                            if regular(path) {
                                row.payload.push(path.into());
                            }
                            row.fragments.push(account::fragment(account.zim_dir.as_deref(), channel, name, path));
                        }
                    }
                }
                Domain::KeyProvider => row.payload.extend(
                    raw["resources"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|v| v["path"].as_str().map(PathBuf::from))
                        .filter(|p| regular(p)),
                ),
                Domain::FileProvider => row.payload.extend(
                    raw["files"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|v| literal_source(&v["source"], &offer.path))
                        .filter(|p| regular(p)),
                ),
                _ => (),
            }
        } else if matches!(c.domain, Domain::Zim | Domain::McpProvider) {
            row.taken = Check::Unknown;
        }
        row.offer = Some(offer);
        vec![row]
    }

    fn deployment(&mut self, c: Collection, owner: &Owner, account: &Account) {
        let fixed = match c.domain {
            Domain::Zim => "zim-provider.json",
            Domain::McpProvider => "configs/mcp/provider.json",
            Domain::KeyProvider => "keybinding-producer.json",
            Domain::KeyConsumer => "keybindings/consumers",
            Domain::McpConsumer => "configs/mcp/consumers",
            Domain::FileProvider => "configs/files/providers",
            Domain::FileConsumer => "configs/files/consumers",
        };
        let mut offers = Vec::new();
        match c.domain {
            Domain::Zim | Domain::McpProvider | Domain::KeyProvider => {
                offers.extend(self.descriptor(c, owner, owner.etc.join(fixed), None, None, account));
            }
            _ => {
                for scope in Scope::BOTH {
                    let dir = owner.etc.join(fixed).join(scope.name());
                    for (id, path) in deployment::json_paths(&dir, &mut self.warnings) {
                        offers.extend(self.descriptor(c, owner, path, Some(id), Some(scope), account));
                    }
                }
            }
        }
        if c.domain == Domain::McpProvider {
            let mut candidates = deployment::json_paths(&owner.etc.join("mcp"), &mut self.warnings);
            candidates.extend(deployment::json_paths(&owner.etc.join("mcp-portable"), &mut self.warnings));
            let covered: BTreeSet<_> = offers.iter().flat_map(|r| &r.payload).filter_map(|p| fs::canonicalize(p).ok()).collect();
            for (id, path) in candidates {
                if regular(&path) && fs::canonicalize(&path).is_ok_and(|p| !covered.contains(&p)) {
                    // Receiver inventory paths keep their receiver owner even if they link to a producer.
                    let mut row = Row::new(c, Some(id), Identity::Exact, Some(owner));
                    row.payload.push(path);
                    self.rows.push(row);
                }
            }
            let shorthand = owner.etc.join("mcp.json");
            if regular(&shorthand) && fs::canonicalize(&shorthand).is_ok_and(|p| !covered.contains(&p)) {
                let id = owner.deployment_type.clone().filter(|s| valid_id(s));
                let mut row = Row::new(c, id.clone(), if id.is_some() { Identity::Lead } else { Identity::Unknown }, Some(owner));
                row.payload.push(shorthand);
                self.rows.push(row);
            }
        }
        self.rows.extend(offers);
    }

    fn register(&mut self, c: Collection, owners: &[Owner], snapshots: &[registry::Snapshot]) {
        let mut index: BTreeMap<PathBuf, Vec<usize>> = BTreeMap::new();
        for (i, row) in self.rows.iter_mut().enumerate().filter(|(_, r)| r.collection == c.path) {
            let scope = row.offer.as_ref().and_then(|o| o.audience);
            row.registry_complete = snapshots.iter().filter(|s| scope.is_none_or(|scope| s.scope() == scope)).all(|s| s.complete);
            if let Some(offer) = &row.offer {
                index.entry(physical(&offer.path)).or_default().push(i);
            }
        }
        for snapshot in snapshots {
            for record in &snapshot.records {
                let mut matched_winner = false;
                let mut matched_any = false;
                for slot in &record.source.observations {
                    if !slot.regular() {
                        continue;
                    }
                    if let Some(rows) = index.get(&physical(&slot.path)) {
                        matched_any = true;
                        matched_winner |= slot.path == record.source.winner.path;
                        for &i in rows {
                            self.rows[i].registered.push(registration(snapshot, record, slot));
                        }
                    }
                }
                let winner = &record.source.winner;
                if !matched_winner && !(matched_any && winner.mask) {
                    let path = physical(&winner.path);
                    let owner = owners.iter().filter(|o| path.starts_with(&o.etc)).max_by_key(|o| o.etc.as_os_str().len());
                    let mut row = Row::new(c, Some(record.id.clone()), Identity::Exact, owner);
                    row.registry_complete = snapshot.complete;
                    row.registered.push(registration(snapshot, record, winner));
                    self.rows.push(row);
                }
            }
        }
    }
}

fn physical(p: &Path) -> PathBuf {
    fs::canonicalize(p).unwrap_or_else(|_| p.into())
}

fn registration(s: &registry::Snapshot, r: &registry::Record, slot: &registry::Slot) -> Registration {
    Registration {
        scope: s.scope(),
        id: r.id.clone(),
        effective_state: r.state,
        effective: r.source.winner.path == slot.path && r.state != State::Conflict,
        complete: s.complete,
        path: slot.path.clone(),
        layer: slot.root_index,
        root: slot.root.clone(),
        winner: r.source.winner.path.clone(),
        slot_disabled: slot.disabled,
    }
}

#[derive(Serialize)]
pub struct RegistryGap {
    collection: String,
    scope: Scope,
    roots: Vec<PathBuf>,
}

#[derive(Serialize)]
pub struct Listing {
    account: Account,
    registry_witness: Witness,
    registry_gaps: Vec<RegistryGap>,
    warnings: Vec<Warning>,
    rows: Vec<Row>,
}

pub fn inspect(kind: Option<Kind>, account: Account) -> Listing {
    let snapshots = COLLECTIONS
        .into_iter()
        .filter(|c| kind.is_none_or(|k| k == Kind::of(*c)))
        .map(|c| {
            (
                c,
                Scope::BOTH.map(|scope| registry::direct(c.path, Some(c.domain), scope)).into_iter().collect(),
            )
        })
        .collect();
    gather(account, &deployment::bases(), snapshots)
}

fn gather(account: Account, bases: &[(PathBuf, bool)], snapshots: Vec<(Collection, Vec<registry::Snapshot>)>) -> Listing {
    let mut inv = Inventory::default();
    let owners = deployment::discover(bases, &mut inv.warnings);
    let clients = if snapshots.iter().any(|(c, _)| c.domain == Domain::McpProvider) {
        Client::known(account.config_home.as_deref())
    } else {
        Vec::new()
    };
    let mut gaps = Vec::new();
    for (c, snapshots) in snapshots {
        for owner in &owners {
            inv.deployment(c, owner, &account);
        }
        inv.register(c, &owners, &snapshots);
        gaps.extend(snapshots.into_iter().filter(|s| !s.complete).map(|s| RegistryGap {
            scope: s.scope(),
            roots: s.unknown_roots().cloned().collect(),
            collection: s.collection,
        }));
    }
    for row in &mut inv.rows {
        row.finish(&clients);
    }
    inv.rows.sort_by(|a, b| {
        (a.kind, a.collection, &a.id, a.owner.as_ref().map(|o| &o.name), &a.proof).cmp(&(
            b.kind,
            b.collection,
            &b.id,
            b.owner.as_ref().map(|o| &o.name),
            &b.proof,
        ))
    });
    Listing {
        account,
        registry_witness: Witness::Direct,
        registry_gaps: gaps,
        warnings: inv.warnings,
        rows: inv.rows,
    }
}

impl Listing {
    pub fn complete(&self) -> bool {
        self.registry_gaps.is_empty()
    }

    pub fn write(&self, out: &mut impl Write, json: bool) -> io::Result<()> {
        if json {
            return local::write_json(out, self);
        }
        let path = |p: Option<&Path>| local::optional_path(p);
        writeln!(
            out,
            "Account uid:{}\tconfig:{}\tzim:{}\tregistry:direct",
            self.account.uid,
            path(self.account.config_home.as_deref()),
            path(self.account.zim_dir.as_deref())
        )?;
        for gap in &self.registry_gaps {
            writeln!(out, "Registry {} {}: unknown (incomplete)", gap.collection, gap.scope.name())?;
            for p in &gap.roots {
                writeln!(out, "  unknown root\t{}", local::path_label(p))?;
            }
        }
        for warning in &self.warnings {
            writeln!(out, "Warning\t{}\t{}", local::path_label(&warning.path), warning.issue)?;
        }
        for row in &self.rows {
            let rungs = row.rungs.iter().map(|r| r.name()).collect::<Vec<_>>().join(",");
            writeln!(
                out,
                "row\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
                row.kind.name(),
                row.collection,
                row.id.as_deref().map(local::label).as_deref().unwrap_or("(no id)"),
                row.identity.name(),
                row.owner.as_ref().map(|o| local::label(&o.name)).as_deref().unwrap_or("(owner unknown)"),
                rungs,
                row.registry_label(),
                row.taken.name(),
                local::path_label(&row.proof)
            )?;
            if let Some(o) = &row.owner {
                writeln!(
                    out,
                    "    deployment\t{}\tetc:{}\tplaybook:{}\tcatalog:{}\tactions:{}",
                    local::path_label(&o.dir),
                    local::path_label(&o.etc),
                    path(o.playbook.as_deref()),
                    path(o.catalog.as_deref()),
                    o.actions.join(",")
                )?;
            }
            for p in &row.payload {
                writeln!(out, "    payload\t{}", local::path_label(p))?;
            }
            if let Some(offer) = &row.offer {
                writeln!(
                    out,
                    "    offer\t{}\t{}\t{}\t{}",
                    offer.id.as_deref().unwrap_or("-"),
                    if offer.valid { "valid" } else { "invalid" },
                    offer.audience.map(Scope::name).unwrap_or("-"),
                    local::path_label(&offer.path)
                )?;
            }
            for reg in &row.registered {
                writeln!(
                    out,
                    "    registered\t{}\t{}\t{}{}\t{}\tlayer:{}\t{}\t{}\twinner:{}",
                    reg.scope.name(),
                    local::label(&reg.id),
                    reg.effective_state.name(),
                    if reg.complete { "" } else { " (incomplete)" },
                    if reg.effective {
                        "effective slot"
                    } else if reg.slot_disabled {
                        "non-effective disabled slot"
                    } else {
                        "non-effective slot"
                    },
                    reg.layer,
                    local::path_label(&reg.root),
                    local::path_label(&reg.path),
                    local::path_label(&reg.winner)
                )?;
            }
            for f in &row.fragments {
                writeln!(
                    out,
                    "    fragment\t{}/{}\t{}\t{}",
                    f.channel,
                    f.name,
                    f.check.name(),
                    local::path_label(&f.offered)
                )?;
                for s in &f.slots {
                    writeln!(
                        out,
                        "      import\t{}\t{}\t{}",
                        if s.disabled { "disabled spelling" } else { "ordinary spelling" },
                        s.check.name(),
                        local::path_label(&s.path)
                    )?;
                }
            }
            for m in &row.membership {
                m.write(out)?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fixture::Tree;
    use serde_json::json;
    use std::os::unix::fs::symlink;

    fn write(path: &Path, value: Value) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, value.to_string()).unwrap();
    }

    #[test]
    fn projected_ladder_is_bounded_and_mcp_values_do_not_escape() {
        let fixture = Tree::new("available");
        let root = fixture.path();
        let deployments = root.join("deployments");
        let etc = deployments.join("demo/etc");
        let etc_alias = deployments.join("demo-alias");
        let config = root.join("config");
        let zim_dir = config.join("zsh");
        let payload = etc.join("fragments/demo.conf");
        let other = etc.join("fragments/other.conf");
        write(&payload, json!("fragment"));
        write(&other, json!("different file"));
        symlink(deployments.join("demo"), &etc_alias).unwrap();

        write(
            &etc.join("compfuzor-runtime/catalog.json"),
            json!({
                "deployment": {"dir":deployments.join("demo"),"name":"demo-git","type":"demo","source":{"playbook":"relative/marker.pb"}},
                "actions":[{"action":"install"},{"action":"install"},{"action":"uninstall"}]
            }),
        );
        write(
            &etc.join("zim-provider.json"),
            json!({"version":1,"id":"demo-git","fragments":[
                {"channel":"zimrc","name":"10-demo.conf","path":payload},
                {"channel":"zimrc","name":"20-demo.conf","path":payload},
                {"channel":"zimenv","name":"30-demo.conf","path":payload}
            ]}),
        );
        let imports = zim_dir.join("zimrc.d");
        fs::create_dir_all(&imports).unwrap();
        let disabled = imports.join("10-demo.conf.disabled");
        symlink(&payload, &disabled).unwrap();
        symlink(&other, imports.join("20-demo.conf")).unwrap();

        let secret_url = "https://mcp-sentinel.example/never-emit";
        let secret_header = "never-emit-mcp-header";
        let secret_arg = "never-emit-mcp-argv";
        let secret_env = "never-emit-mcp-env";
        let portable = json!({"type":"remote","url":secret_url,"headers":{"Secret":secret_header}});
        write(&etc.join("mcp.json"), portable.clone());
        write(&etc.join("mcp-portable/named.json"), portable.clone());
        write(&etc.join("mcp/bound.json"), portable.clone());
        write(
            &etc.join("configs/mcp/provider.json"),
            json!({"version":1,"id":"publisher","contract":"compfuzor.mcp.server/v1","records":[{
                "id":"bound","source":{"path":etc.join("mcp/bound.json")}
            }]}),
        );
        write(
            &etc.join("configs/files/providers/user/settings.json"),
            json!({"version":1,"id":"settings","audience":"user","contract":"settings/v1","files":[{
                "name":"demo.conf","source":{"path":payload}
            }]}),
        );
        write(&deployments.join("demo/build/product/etc/mcp/never-walk.json"), portable.clone());
        write(
            &config.join("opencode/opencode.json"),
            json!({"mcp":{"servers":{
                "demo":{"disabled": false,"command":[secret_arg],"environment":{"VAR":secret_env}},
                "bound":{"disabled":false,"url":secret_url,"headers":{"Secret":secret_header}},
                "named":{"disabled":true,"url":secret_url,"headers":{"Secret":secret_header}}
            }}}),
        );
        write(
            &config.join("mcp/mcp_servers.json"),
            json!({"mcpServers":{"named":portable, "bound":{"disabled":null}}}),
        );

        let registry = root.join("registry");
        fs::create_dir(&registry).unwrap();
        symlink(etc.join("configs/mcp/provider.json"), registry.join("publisher.json.disabled")).unwrap();
        let failed_root = root.join("not-a-root");
        write(&failed_root, json!(false));
        let snapshots = COLLECTIONS
            .into_iter()
            .map(|c| {
                let path = match c.domain {
                    Domain::McpProvider => registry.clone(),
                    Domain::FileProvider => failed_root.clone(),
                    _ => root.join("absent"),
                };
                (c, vec![registry::inspect(c.path, Some(c.domain), Scope::User, &[path])])
            })
            .collect();
        let account = Account {
            uid: 1234,
            config_home: Some(config),
            zim_dir: Some(zim_dir),
        };
        let listing = gather(account, &[(deployments, false)], snapshots);
        assert!(!listing.complete());
        let mut text = Vec::new();
        let mut json_bytes = Vec::new();
        listing.write(&mut text, false).unwrap();
        listing.write(&mut json_bytes, true).unwrap();
        let text = String::from_utf8(text).unwrap();
        let json_text = String::from_utf8(json_bytes).unwrap();
        for output in [&text, &json_text] {
            for value in [secret_url, secret_header, secret_arg, secret_env, "never-walk"] {
                assert!(!output.contains(value));
            }
        }
        let data: Value = serde_json::from_str(&json_text).unwrap();
        let rows = data["rows"].as_array().unwrap();
        assert_eq!(rows.len(), 5);
        assert_eq!(rows.len(), text.lines().filter(|l| l.starts_with("row\t")).count());
        let row = |id| rows.iter().find(|r| r["id"] == id).unwrap();
        let zim = row("demo-git");
        assert_eq!(zim["proof"], json!(disabled));
        assert_eq!(zim["rungs"], json!(["payload", "offer", "taken"]));
        assert_eq!(zim["fragments"][1]["check"], "different");
        assert_eq!(zim["fragments"][2]["check"], "not-listed");
        assert_eq!(zim["owner"]["playbook"], "relative/marker.pb");
        assert_eq!(zim["owner"]["actions"], json!(["install", "uninstall"]));
        assert_eq!(row("named")["membership"][0]["disabled"], "true");
        assert_eq!(row("named")["membership"][1]["disabled"], "unspecified");
        assert_eq!(row("bound")["membership"][0]["disabled"], "false");
        assert_eq!(row("bound")["membership"][1]["disabled"], "unknown");
        assert_eq!(row("bound")["rungs"], json!(["payload", "offer", "registered", "taken"]));
        assert_eq!(row("bound")["registered"][0]["id"], "publisher");
        assert_eq!(row("bound")["registered"][0]["effective_state"], "disabled");
        assert_eq!(row("demo")["identity"], "lead");
        assert_eq!(row("demo")["membership"][0]["check"], "lead");
        assert_eq!(row("demo")["rungs"], json!(["payload"]));
        assert_eq!(row("settings")["taken"], "unchecked");
        assert_eq!(row("settings")["registry_complete"], false);
    }
}
