//! Declarations only. Never interpret an MCP record or bind a CONFIG selector.
use crate::local::safe_stem;
use serde_json::Value as V;
use std::{collections::HashSet, path::Path};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Domain {
    KeyProvider,
    KeyConsumer,
    Zim,
    McpProvider,
    McpConsumer,
    FileProvider,
    FileConsumer,
}

impl Domain {
    pub fn id_key(self) -> &'static str {
        if self == Self::KeyProvider { "producer" } else { "id" }
    }

    pub fn id(self, v: &V) -> Option<&str> {
        v[self.id_key()].as_str().filter(|s| valid_id(s))
    }

    pub fn scope(self, v: &V) -> Option<&str> {
        match self {
            Self::KeyConsumer | Self::McpConsumer | Self::FileProvider | Self::FileConsumer => v["audience"].as_str(),
            _ => None,
        }
    }

    pub fn valid(self, v: &V) -> bool {
        if v["version"].as_f64() != Some(1.0)
            || self.id(v).is_none()
            || v.get("enabled").is_some_and(|flag| !flag.is_boolean())
            || self.scope(v).is_some_and(|s| !matches!(s, "user" | "system"))
        {
            return false;
        }
        match self {
            Self::Zim => v["fragments"].as_array().is_some_and(|list| {
                unique(list.iter().map(|f| {
                    let channel = f["channel"].as_str()?;
                    let name = f["name"].as_str()?;
                    (zim_name(channel, name) && absolute(&f["path"]) && f.get("enabled").is_none_or(V::is_boolean)).then_some((channel, name))
                }))
            }),
            Self::KeyProvider => {
                v["order"].as_f64().is_some_and(f64::is_finite)
                    && all(&v["resources"], |r| absolute(&r["path"]))
                    && all(&v["targets"], |t| matches!(t.as_str(), Some("niri" | "umbriel")))
            }
            Self::KeyConsumer => {
                self.scope(v).is_some()
                    && nonempty(&v["adapter"]).is_some()
                    && v["contexts"]
                        .as_array()
                        .is_some_and(|list| unique(list.iter().map(nonempty)) && list.contains(&v["defaultContext"]))
                    && selector(&v["profile"], 0)
            }
            Self::McpProvider => {
                v["contract"] == MCP_CONTRACT
                    && v["records"]
                        .as_array()
                        .is_some_and(|list| !list.is_empty() && unique(list.iter().map(|r| id(&r["id"]).filter(|_| selector(&r["source"], 0)))))
                    && (v["receivers"].is_null() || v["receivers"].as_array().is_some_and(|list| unique(list.iter().map(id))))
            }
            Self::McpConsumer => {
                let a = &v["accepts"];
                self.scope(v).is_some()
                    && v["registration"] == "link"
                    && a["contract"] == MCP_CONTRACT
                    && a["transports"].as_array().is_some_and(|l| !l.is_empty())
                    && all(&a["transports"], |t| matches!(t.as_str(), Some("local" | "remote")))
                    && all(&a["optionalFields"], |t| matches!(t.as_str(), Some("environment" | "headers" | "cwd")))
                    && matches!(a["references"].as_str(), Some("none" | "native-dollar-env" | "rewrite-env"))
                    && binding(&v["config"], false)
            }
            Self::FileProvider => {
                self.scope(v).is_some()
                    && keys(v, &["version", "id", "audience", "enabled", "contract", "files"])
                    && file_contract(&v["contract"])
                    && v["files"].as_array().is_some_and(|list| {
                        !list.is_empty()
                            && unique(
                                list.iter()
                                    .map(|f| id(&f["name"]).filter(|_| keys(f, &["name", "source"]) && selector(&f["source"], 0))),
                            )
                    })
            }
            Self::FileConsumer => {
                self.scope(v).is_some()
                    && keys(v, &["version", "id", "audience", "enabled", "accepts", "config", "registration"])
                    && v["registration"] == "link"
                    && keys(&v["accepts"], &["contract"])
                    && file_contract(&v["accepts"]["contract"])
                    && binding(&v["config"], true)
            }
        }
    }
}

const MCP_CONTRACT: &str = "compfuzor.mcp.server/v1";

pub fn valid_id(s: &str) -> bool {
    safe_stem(s) && !s.ends_with(".disabled")
}

pub fn zim_name(channel: &str, name: &str) -> bool {
    matches!(channel, "zimrc" | "zimenv") && safe_stem(name) && name.ends_with(".conf")
}

fn id(v: &V) -> Option<&str> {
    v.as_str().filter(|s| valid_id(s))
}

fn nonempty(v: &V) -> Option<&str> {
    v.as_str().filter(|s| !s.trim().is_empty())
}

fn text(v: &V) -> Option<&str> {
    nonempty(v).filter(|s| !s.contains(['\0', '\r', '\n', '\t']))
}

fn absolute(v: &V) -> bool {
    v.as_str().is_some_and(|s| Path::new(s).is_absolute())
}

fn all(v: &V, f: impl FnMut(&V) -> bool) -> bool {
    v.as_array().is_some_and(|l| l.iter().all(f))
}

fn unique<T: Eq + std::hash::Hash>(mut values: impl Iterator<Item = Option<T>>) -> bool {
    let mut seen = HashSet::new();
    values.all(|v| v.is_some_and(|v| seen.insert(v)))
}

fn keys(v: &V, keys: &[&str]) -> bool {
    v.as_object().is_some_and(|m| m.keys().all(|k| keys.contains(&k.as_str())))
}

fn selector(v: &V, depth: usize) -> bool {
    if depth > 32 || !keys(v, &["path", "relative", "env", "default", "ignore", "suffix"]) {
        return false;
    }
    let mut locators = ["path", "relative", "env"].into_iter().filter_map(|k| v.get(k));
    locators.next().and_then(nonempty).is_some()
        && locators.next().is_none()
        && v.get("ignore").is_none_or(|v| all(v, V::is_string))
        && v.get("default").is_none_or(|v| selector(v, depth + 1))
        && v.get("suffix").is_none_or(|suffix| {
            v.get("env").is_some()
                && suffix.as_str().is_some_and(|s| {
                    if s.is_empty() || s.starts_with('/') || s.contains(['$', '~']) {
                        return false;
                    }
                    let n = crate::local::normalize(Path::new("/").join(s).as_path());
                    // Resolve a relative suffix without swallowing leading `..`.
                    let depth = s.split('/').fold(0_i64, |d, c| match c {
                        "" | "." => d,
                        ".." => d - 1,
                        _ if d < 0 => d,
                        _ => d + 1,
                    });
                    n != Path::new("/") && depth > 0
                })
        })
}

fn file_contract(v: &V) -> bool {
    v.as_str()
        .and_then(|s| s.split_once("/v"))
        .is_some_and(|(ns, n)| safe_stem(ns) && n.as_bytes().first().is_some_and(|b| matches!(b, b'1'..=b'9')) && n.bytes().all(|b| b.is_ascii_digit()))
}

fn binding(v: &V, file: bool) -> bool {
    (!file || (keys(v, &["spec", "runner", "definition", "recipe", "input", "context"]) && v["context"] != "canonical"))
        && selector(&v["spec"], 0)
        && selector(&v["runner"], 0)
        && ["definition", "recipe", "input", "context"]
            .into_iter()
            .all(|k| if file { id(&v[k]).is_some() } else { text(&v[k]).is_some() })
}
