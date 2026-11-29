//! Current account evidence, with MCP observations restricted to ID and disabled.
use crate::{deployment::regular, local};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs, io,
    path::{Path, PathBuf},
};

#[derive(Serialize)]
pub struct Account {
    pub uid: libc::uid_t,
    pub config_home: Option<PathBuf>,
    pub zim_dir: Option<PathBuf>,
}

impl Account {
    pub fn current(zim_dir: Option<PathBuf>) -> Self {
        let config_home = local::config_home();
        let zim_dir = zim_dir.or_else(|| config_home.as_ref().map(|p| p.join("zsh")));
        // SAFETY: geteuid takes no arguments and does not consult NSS.
        Self {
            uid: unsafe { libc::geteuid() },
            config_home,
            zim_dir,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Check {
    Taken,
    Different,
    NotListed,
    Unknown,
    Unchecked,
    Lead,
}

impl Check {
    pub fn name(self) -> &'static str {
        match self {
            Self::Taken => "taken",
            Self::Different => "different target",
            Self::NotListed => "not listed",
            Self::Unknown => "unknown",
            Self::Unchecked => "unchecked",
            Self::Lead => "lead only",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Disabled {
    True,
    False,
    Unspecified,
    Unknown,
}
impl Disabled {
    pub fn name(self) -> &'static str {
        match self {
            Self::True => "true",
            Self::False => "false",
            Self::Unspecified => "unspecified",
            Self::Unknown => "unknown",
        }
    }
}

#[derive(Serialize)]
pub struct Fragment {
    pub channel: String,
    pub name: String,
    pub offered: PathBuf,
    pub check: Check,
    pub slots: Vec<Import>,
}

#[derive(Serialize)]
pub struct Import {
    pub path: PathBuf,
    pub disabled: bool,
    pub check: Check,
}

fn absence(e: &io::Error) -> bool {
    e.kind() == io::ErrorKind::NotFound
}

pub fn fragment(dir: Option<&Path>, channel: &str, name: &str, offered: &Path) -> Fragment {
    let mut result = Fragment {
        channel: channel.into(),
        name: name.into(),
        offered: offered.into(),
        check: Check::Unknown,
        slots: Vec::new(),
    };
    let Some(dir) = dir else {
        return result;
    };
    let dir = dir.join(format!("{channel}.d"));
    let source = fs::canonicalize(offered).ok().filter(|p| regular(p));
    let mut unknown = false;
    for disabled in [false, true] {
        let path = dir.join(if disabled { format!("{name}.disabled") } else { name.into() });
        let check = match fs::symlink_metadata(&path) {
            Err(e) if absence(&e) => continue,
            Err(_) => {
                unknown = true;
                Check::Unknown
            }
            Ok(_) => match (fs::canonicalize(&path), &source) {
                (Ok(candidate), Some(source)) if candidate == *source => Check::Taken,
                (Ok(_), Some(_)) => Check::Different,
                _ => {
                    unknown = true;
                    Check::Unknown
                }
            },
        };
        result.slots.push(Import { path, disabled, check });
    }
    result.check = if result.slots.iter().any(|s| s.check == Check::Taken) {
        Check::Taken
    } else if unknown {
        Check::Unknown
    } else if !result.slots.is_empty() {
        Check::Different
    } else {
        Check::NotListed
    };
    result
}

#[derive(Debug, Serialize)]
pub struct Membership {
    client: &'static str,
    pub path: PathBuf,
    pub check: Check,
    disabled: Option<Disabled>,
}

pub struct Client {
    name: &'static str,
    path: PathBuf,
    ids: Option<BTreeMap<String, Disabled>>,
}

impl Client {
    pub fn known(config_home: Option<&Path>) -> Vec<Self> {
        let Some(config_home) = config_home else { return Vec::new() };
        [
            ("opencode", "opencode/opencode.json", &["mcp", "servers"][..]),
            ("mcp-cli", "mcp/mcp_servers.json", &["mcpServers"][..]),
        ]
        .into_iter()
        .map(|(name, relative, keys)| {
            let path = config_home.join(relative);
            let ids = match local::json::<Value>(&path) {
                Ok(value) => project_client(&value, keys),
                Err(e) if absence(&e) && fs::symlink_metadata(&path).is_err_and(|e| absence(&e)) => Some(BTreeMap::new()),
                Err(_) => None,
            };
            Self { name, path, ids }
        })
        .collect()
    }

    pub fn membership(&self, id: &str, lead: bool) -> Membership {
        let (check, disabled) = match &self.ids {
            None => (Check::Unknown, None),
            Some(ids) => match ids.get(id) {
                None => (Check::NotListed, None),
                Some(d) if lead => (Check::Lead, Some(*d)),
                Some(d) => (Check::Taken, Some(*d)),
            },
        };
        Membership {
            client: self.name,
            path: self.path.clone(),
            check,
            disabled,
        }
    }
}

fn project_client(doc: &Value, keys: &[&str]) -> Option<BTreeMap<String, Disabled>> {
    let mut map = doc.as_object()?;
    for key in keys {
        // A valid document can omit MCP configuration altogether.
        let Some(node) = map.get(*key) else {
            return Some(BTreeMap::new());
        };
        map = node.as_object()?;
    }
    Some(
        map.iter()
            .map(|(key, entry)| {
                let disabled = match entry.as_object() {
                    Some(e) => match e.get("disabled") {
                        Some(Value::Bool(true)) => Disabled::True,
                        Some(Value::Bool(false)) => Disabled::False,
                        None => Disabled::Unspecified,
                        _ => Disabled::Unknown,
                    },
                    None => Disabled::Unknown,
                };
                (key.clone(), disabled)
            })
            .collect(),
    )
}

impl Membership {
    pub fn write(&self, out: &mut impl io::Write) -> io::Result<()> {
        writeln!(
            out,
            "    client\t{}\t{}\tdisabled:{}\t{}",
            self.client,
            self.check.name(),
            self.disabled.map(Disabled::name).unwrap_or("-"),
            local::path_label(&self.path)
        )
    }
}
