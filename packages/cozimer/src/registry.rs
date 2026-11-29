//! Read-only whole-entry resolution, matching Compfuzor's Figments policy.
use crate::{
    descriptor::{Domain, valid_id},
    local,
};
use clap::ValueEnum;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    env, fs,
    io::{self, Read, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

#[derive(Clone, Copy, Debug)]
pub struct Collection {
    pub path: &'static str,
    pub alias: &'static str,
    pub domain: Domain,
}

pub const COLLECTIONS: [Collection; 7] = [
    Collection {
        path: "keybindings/providers.d",
        alias: "keybinding-providers",
        domain: Domain::KeyProvider,
    },
    Collection {
        path: "keybindings/consumers.d",
        alias: "keybinding-consumers",
        domain: Domain::KeyConsumer,
    },
    Collection {
        path: "zim/providers.d",
        alias: "zim-providers",
        domain: Domain::Zim,
    },
    Collection {
        path: "configs/mcp/providers.d",
        alias: "config-mcp-providers",
        domain: Domain::McpProvider,
    },
    Collection {
        path: "configs/mcp/consumers.d",
        alias: "config-mcp-consumers",
        domain: Domain::McpConsumer,
    },
    Collection {
        path: "configs/files/providers.d",
        alias: "config-file-providers",
        domain: Domain::FileProvider,
    },
    Collection {
        path: "configs/files/consumers.d",
        alias: "config-file-consumers",
        domain: Domain::FileConsumer,
    },
];

pub fn collection(name: &str) -> Option<Collection> {
    COLLECTIONS.into_iter().find(|c| name == c.alias || name == c.path)
}

pub fn valid_collection(name: &str) -> bool {
    name.ends_with(".d") && name.contains('/') && name.split('/').all(local::safe_stem)
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, ValueEnum, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    User,
    System,
}
impl Scope {
    pub const BOTH: [Self; 2] = [Self::User, Self::System];
    pub fn name(self) -> &'static str {
        match self {
            Self::User => "user",
            Self::System => "system",
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, ValueEnum, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Witness {
    Direct,
    Runtime,
}
impl Witness {
    fn name(self) -> &'static str {
        match self {
            Self::Direct => "direct",
            Self::Runtime => "runtime",
        }
    }
}

fn search_dirs(key: &str, fallback: &str) -> Vec<PathBuf> {
    let value = env::var_os(key).filter(|s| !s.is_empty()).unwrap_or_else(|| fallback.into());
    env::split_paths(&value).filter(|p| p.is_absolute()).collect()
}

pub fn roots(name: &str, scope: Scope) -> io::Result<Vec<PathBuf>> {
    let mask = format!("{}.mask.d", name.strip_suffix(".d").expect("validated collection"));
    let paths = if scope == Scope::System {
        let mut paths = ["/usr/share", "/usr/local/share", "/var/lib", "/etc"]
            .map(|base| Path::new(base).join("compfuzor/system").join(name))
            .to_vec();
        paths.push(Path::new("/etc/compfuzor/system").join(mask));
        paths
    } else {
        let no_home = || io::Error::other("neither HOME nor the required XDG home is absolute");
        let mut data = search_dirs("XDG_DATA_DIRS", "/usr/local/share:/usr/share");
        data.reverse();
        data.push(local::data_home().ok_or_else(no_home)?);
        let mut config = search_dirs("XDG_CONFIG_DIRS", "/etc/xdg");
        config.reverse();
        config.push(local::config_home().ok_or_else(no_home)?);
        data.into_iter()
            .map(|p| p.join("compfuzor").join(name))
            .chain(config.into_iter().flat_map(|p| {
                let p = p.join("compfuzor");
                [p.join(name), p.join(&mask)]
            }))
            .collect()
    };
    let mut seen = HashSet::new();
    let mut paths: Vec<_> = paths.iter().rev().map(|p| local::normalize(p)).filter(|p| seen.insert(p.clone())).collect();
    paths.reverse();
    Ok(paths)
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Active,
    Disabled,
    Masked,
    Conflict,
    Invalid,
}
impl State {
    pub fn name(self) -> &'static str {
        match self {
            Self::Active => "active",
            Self::Disabled => "disabled",
            Self::Masked => "masked",
            Self::Conflict => "conflict",
            Self::Invalid => "invalid",
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
enum RootStatus {
    Ok,
    Missing,
    #[serde(alias = "failed")]
    Unknown,
}

#[derive(Debug, Deserialize, Serialize, Eq, PartialEq)]
struct Root {
    root: PathBuf,
    status: RootStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    detail: Option<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
enum EntryKind {
    File,
    Symlink,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Referent {
    File,
    Directory,
    Special,
    Broken,
    Unknown,
}

#[derive(Clone, Debug, Deserialize, Serialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Slot {
    pub root: PathBuf,
    pub root_index: usize,
    pub path: PathBuf,
    kind: EntryKind,
    pub disabled: bool,
    pub mask: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    link_target: Option<PathBuf>,
    #[serde(skip_serializing_if = "Option::is_none")]
    referent_path: Option<PathBuf>,
    #[serde(skip_serializing_if = "Option::is_none")]
    referent: Option<Referent>,
}

impl Slot {
    pub fn regular(&self) -> bool {
        self.kind == EntryKind::File || self.referent == Some(Referent::File)
    }

    fn unchanged(&self) -> bool {
        let Ok(stat) = fs::symlink_metadata(&self.path) else { return false };
        match self.kind {
            EntryKind::File => stat.is_file(),
            EntryKind::Symlink => stat.is_symlink() && fs::read_link(&self.path).ok().as_ref() == self.link_target.as_ref(),
        }
    }
}

#[derive(Debug, Deserialize, Serialize, Eq, PartialEq)]
pub struct Layered {
    state: State,
    pub winner: Slot,
    pub observations: Vec<Slot>,
}

#[derive(Debug, Deserialize, Serialize, Eq, PartialEq)]
pub struct Record {
    pub id: String,
    pub state: State,
    pub source: Layered,
}

#[derive(Debug, Deserialize, Serialize, Eq, PartialEq)]
struct Policy {
    scope: Scope,
}

#[derive(Debug, Deserialize, Serialize, Eq, PartialEq)]
pub struct Snapshot {
    pub collection: String,
    policy: Policy,
    pub complete: bool,
    roots: Vec<Root>,
    pub records: Vec<Record>,
    #[serde(skip_serializing_if = "Option::is_none")]
    diagnostic: Option<String>,
}

impl Snapshot {
    pub fn unknown_roots(&self) -> impl Iterator<Item = &PathBuf> {
        self.roots.iter().filter(|r| r.status == RootStatus::Unknown).map(|r| &r.root)
    }
    pub fn scope(&self) -> Scope {
        self.policy.scope
    }
    pub fn unknown(name: &str, scope: Scope, reason: impl Into<String>) -> Self {
        Self {
            collection: name.into(),
            policy: Policy { scope },
            complete: false,
            roots: Vec::new(),
            records: Vec::new(),
            diagnostic: Some(reason.into()),
        }
    }
}

fn root_report(root: &Path, error: io::Error) -> (RootStatus, Option<String>) {
    use io::ErrorKind::NotFound;
    if error.kind() == NotFound {
        match fs::symlink_metadata(root) {
            Ok(meta) if meta.is_symlink() => match fs::metadata(root) {
                Err(e) if matches!(e.kind(), NotFound | io::ErrorKind::NotADirectory) => {
                    return (RootStatus::Missing, Some("dangling-symlink".into()));
                }
                Err(e) => return (RootStatus::Unknown, Some(e.to_string())),
                Ok(_) => (),
            },
            Err(e) if e.kind() != NotFound => return (RootStatus::Unknown, Some(e.to_string())),
            _ => (),
        }
        return (RootStatus::Missing, Some("absent".into()));
    }
    (RootStatus::Unknown, Some(error.to_string()))
}

fn observe(root: &Path, root_index: usize, entry: fs::DirEntry, null: Option<&fs::Metadata>) -> io::Result<Option<(String, Slot)>> {
    let name = entry.file_name();
    let name = name.to_string_lossy();
    if name.starts_with('.') {
        return Ok(None);
    }
    let lower = name.to_ascii_lowercase();
    let disabled = lower.ends_with(".disabled");
    let logical = if disabled { &name[..name.len() - ".disabled".len()] } else { &name };
    let Some((id, ext)) = logical.rsplit_once('.') else { return Ok(None) };
    if !ext.eq_ignore_ascii_case("json") {
        return Ok(None);
    }
    let kind = entry.file_type()?;
    let mut slot = Slot {
        path: entry.path(),
        root: root.into(),
        root_index,
        disabled,
        mask: false,
        kind: if kind.is_file() {
            EntryKind::File
        } else if kind.is_symlink() {
            EntryKind::Symlink
        } else {
            return Ok(None);
        },
        link_target: None,
        referent_path: None,
        referent: None,
    };
    if kind.is_symlink() {
        if let Ok(target) = fs::read_link(&slot.path) {
            let lexical = local::normalize(&root.join(&target));
            slot.referent = Some(match fs::metadata(&slot.path) {
                Ok(m) if m.is_file() => Referent::File,
                Ok(m) if m.is_dir() => Referent::Directory,
                Ok(m) => {
                    slot.mask = lexical == Path::new("/dev/null") && null.is_some_and(|n| n.dev() == m.dev() && n.ino() == m.ino());
                    Referent::Special
                }
                Err(e) if matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => Referent::Broken,
                Err(_) => Referent::Unknown,
            });
            slot.referent_path = Some(lexical);
            slot.link_target = Some(target);
        } else {
            slot.referent = Some(Referent::Unknown);
        }
    }
    Ok(Some((id.into(), slot)))
}

pub fn inspect(name: &str, domain: Option<Domain>, scope: Scope, paths: &[PathBuf]) -> Snapshot {
    let mut snapshot = Snapshot {
        collection: name.into(),
        policy: Policy { scope },
        complete: true,
        roots: Vec::new(),
        records: Vec::new(),
        diagnostic: None,
    };
    let mut entries: BTreeMap<Vec<u16>, (String, Vec<Slot>)> = BTreeMap::new();
    let null = fs::metadata("/dev/null").ok();
    for (index, root) in paths.iter().enumerate() {
        let (status, detail) = match local::entries(root).and_then(|entries| {
            entries
                .into_iter()
                .filter_map(|entry| observe(root, index, entry, null.as_ref()).transpose())
                .collect::<io::Result<Vec<_>>>()
        }) {
            Ok(slots) => {
                for (id, slot) in slots {
                    entries.entry(id.encode_utf16().collect()).or_insert_with(|| (id, Vec::new())).1.push(slot);
                }
                (RootStatus::Ok, None)
            }
            Err(e) => root_report(root, e),
        };
        snapshot.complete &= status != RootStatus::Unknown;
        snapshot.roots.push(Root {
            root: root.clone(),
            status,
            detail,
        });
    }
    for (_, (id, observations)) in entries {
        let winner = observations.last().expect("nonempty group");
        let topology = if observations.iter().rev().nth(1).is_some_and(|s| s.root_index == winner.root_index) {
            State::Conflict
        } else if winner.mask {
            State::Masked
        } else if !winner.regular() {
            State::Invalid
        } else if winner.disabled {
            State::Disabled
        } else {
            State::Active
        };
        let state = match domain {
            Some(domain) if matches!(topology, State::Active | State::Disabled) => {
                if !valid_id(&id) || !winner.unchanged() {
                    State::Invalid
                } else {
                    match local::json::<serde_json::Value>(&winner.path) {
                        Ok(v) if domain.valid(&v) && domain.id(&v) == Some(&id) && domain.scope(&v).is_none_or(|s| s == scope.name()) => {
                            if v["enabled"] == false { State::Disabled } else { topology }
                        }
                        _ => State::Invalid,
                    }
                }
            }
            _ => topology,
        };
        snapshot.records.push(Record {
            id,
            state,
            source: Layered {
                state: topology,
                winner: winner.clone(),
                observations,
            },
        });
    }
    snapshot
}

pub fn direct(name: &str, domain: Option<Domain>, scope: Scope) -> Snapshot {
    match roots(name, scope) {
        Ok(paths) => inspect(name, domain, scope, &paths),
        Err(e) => Snapshot::unknown(name, scope, e.to_string()),
    }
}

fn runtime_stdout(entry: &Path, collection: Collection, scope: Scope) -> io::Result<Vec<u8>> {
    const LIMIT: u64 = 16 * 1024 * 1024;
    const TIMEOUT: Duration = Duration::from_secs(10);
    let mut child = Command::new("node")
        .arg(entry)
        .args(["registry", "list", "--collection", collection.alias, "--scope", scope.name(), "--json"])
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_COMPILE_CACHE")
        .env("NODE_DISABLE_COMPILE_CACHE", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let deadline = Instant::now() + TIMEOUT;
    let stdout = child.stdout.take().expect("piped stdout");
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let mut bytes = Vec::new();
        let result = stdout.take(LIMIT + 1).read_to_end(&mut bytes).map(|_| bytes);
        let _ = tx.send(result);
    });
    let result = (|| {
        let bytes = rx.recv_timeout(TIMEOUT).map_err(|_| io::Error::other("runtime stdout timed out"))??;
        if bytes.len() as u64 > LIMIT {
            return Err(io::Error::other("runtime stdout exceeded 16 MiB"));
        }
        loop {
            if let Some(status) = child.try_wait()? {
                return if status.success() {
                    Ok(bytes)
                } else {
                    Err(io::Error::other(format!("registry list failed ({status})")))
                };
            }
            if Instant::now() >= deadline {
                return Err(io::Error::other("runtime did not exit"));
            }
            thread::sleep(Duration::from_millis(5));
        }
    })();
    if result.is_err() {
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

pub fn runtime(entry: Option<&Path>, collection: Collection, scope: Scope) -> Snapshot {
    let result = (|| {
        let entry = entry.ok_or_else(|| io::Error::other("no runtime found; pass --runtime /absolute/path"))?;
        let bytes = runtime_stdout(entry, collection, scope)?;
        // Drop payloads and errors on input, not at display time.
        let snapshot: Snapshot = serde_json::from_slice(&bytes).map_err(|_| io::Error::other("unexpected runtime JSON"))?;
        if snapshot.collection != collection.path
            || snapshot.scope() != scope
            || !snapshot.complete
            || snapshot.roots.iter().any(|r| r.status == RootStatus::Unknown)
            || snapshot.diagnostic.is_some()
        {
            return Err(io::Error::other("runtime did not return a complete snapshot for this collection and scope"));
        }
        Ok(snapshot)
    })();
    result.unwrap_or_else(|e: io::Error| Snapshot::unknown(collection.path, scope, e.to_string()))
}

#[derive(Serialize)]
pub struct Listing {
    pub witness: Witness,
    pub snapshots: Vec<Snapshot>,
}

impl Listing {
    pub fn write(&self, out: &mut impl Write, json: bool) -> io::Result<()> {
        if json {
            return local::write_json(out, self);
        }
        for s in &self.snapshots {
            writeln!(
                out,
                "{}\t{}\t{}\t{}",
                local::label(&s.collection),
                s.scope().name(),
                self.witness.name(),
                if !s.complete {
                    "unknown (incomplete)"
                } else if s.records.is_empty() {
                    "empty"
                } else {
                    "complete"
                }
            )?;
            if let Some(d) = &s.diagnostic {
                writeln!(out, "  diagnostic\t{}", local::label(d))?;
            }
            for r in &s.roots {
                writeln!(
                    out,
                    "  root\t{}\t{}\t{}",
                    local::path_label(&r.root),
                    match r.status {
                        RootStatus::Ok => "ok",
                        RootStatus::Missing => "missing",
                        RootStatus::Unknown => "unknown",
                    },
                    r.detail.as_deref().map(local::label).as_deref().unwrap_or("-")
                )?;
            }
            for r in &s.records {
                writeln!(
                    out,
                    "  entry\t{}\t{}\t{}",
                    local::label(&r.id),
                    r.state.name(),
                    local::path_label(&r.source.winner.path)
                )?;
                for s in &r.source.observations {
                    writeln!(
                        out,
                        "    layer {}\t{}\t{}{}\t{}\t{}",
                        s.root_index,
                        local::path_label(&s.root),
                        if s.mask {
                            "mask"
                        } else if s.disabled {
                            "disabled slot"
                        } else {
                            "slot"
                        },
                        if s.regular() || s.mask { "" } else { " (unusable)" },
                        local::path_label(&s.path),
                        local::optional_path(s.referent_path.as_deref())
                    )?;
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fixture::Tree;
    use serde_json::{Value, json};
    use std::os::unix::fs::symlink;

    #[test]
    fn matches_captured_runtime_for_each_collection() {
        let spec: Value = serde_json::from_str(include_str!("../tests/fixtures/registry-input.json")).unwrap();
        let expected: Value = serde_json::from_str(include_str!("../tests/fixtures/registry-expected.json")).unwrap();
        let tree = Tree::new("registry");
        for c in COLLECTIONS {
            let base = tree.path().join(c.alias);
            fs::create_dir(&base).unwrap();
            let items = spec[c.alias].as_object().unwrap();
            for dir in ["low", "high", "masks"] {
                if !items.contains_key(dir) {
                    fs::create_dir(base.join(dir)).unwrap();
                }
            }
            for (name, value) in items {
                if let Some(target) = value.as_str() {
                    symlink(target, base.join(name)).unwrap();
                } else {
                    fs::write(base.join(name), value.to_string()).unwrap();
                }
            }
            let paths = ["low", "missing", "high", "masks"].map(|dir| base.join(dir));
            let s = inspect(c.path, Some(c.domain), Scope::User, &paths);
            let relative = |p: &Path| p.strip_prefix(&base).unwrap_or(p).display().to_string();
            let slot = |s: &Slot| {
                json!([
                    s.root_index,
                    relative(&s.path),
                    s.disabled,
                    s.mask,
                    s.referent,
                    s.referent_path.as_deref().map(relative).unwrap_or_default()
                ])
            };
            let records = s
                .records
                .iter()
                .map(|r| {
                    json!([
                        r.id,
                        r.state,
                        r.source.state,
                        slot(&r.source.winner),
                        r.source.observations.iter().map(slot).collect::<Vec<_>>()
                    ])
                })
                .collect::<Vec<_>>();
            let roots = s
                .roots
                .iter()
                .map(|r| match r.status {
                    RootStatus::Unknown => json!(["failed", null]),
                    _ => json!([r.status, r.detail]),
                })
                .collect::<Vec<_>>();
            assert_eq!(
                json!({"complete":s.complete, "roots": roots, "records": records}),
                expected[c.alias],
                "{}",
                c.alias
            );
            if !s.complete {
                let mut output = Vec::new();
                Listing {
                    witness: Witness::Direct,
                    snapshots: vec![s],
                }
                .write(&mut output, false)
                .unwrap();
                let output = String::from_utf8(output).unwrap();
                assert!(output.contains("unknown (incomplete)"));
                assert!(output.contains(&format!("{}\tunknown\t", base.join("high").display())));
            }
        }
    }
}
