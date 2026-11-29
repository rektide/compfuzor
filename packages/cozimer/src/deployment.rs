//! Fixed-depth Compfuzor deployment layout and selected catalog metadata.
use crate::local;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs, io,
    path::{Path, PathBuf},
};

#[derive(Clone, Debug, Serialize)]
pub struct Owner {
    pub name: String,
    pub dir: PathBuf,
    pub etc: PathBuf,
    pub playbook: Option<PathBuf>,
    pub catalog: Option<PathBuf>,
    pub actions: Vec<String>,
    #[serde(skip)]
    pub deployment_type: Option<String>,
}

#[derive(Deserialize)]
struct Catalog {
    deployment: Deployment,
    #[serde(default)]
    actions: Vec<Action>,
}
#[derive(Deserialize)]
struct Deployment {
    name: String,
    #[serde(rename = "type")]
    deployment_type: Option<String>,
    dir: Option<PathBuf>,
    source: Option<Source>,
}
#[derive(Deserialize)]
struct Source {
    playbook: Option<PathBuf>,
}
#[derive(Deserialize)]
struct Action {
    action: Option<String>,
}

#[derive(Serialize)]
pub struct Warning {
    pub path: PathBuf,
    pub issue: &'static str,
}

/// `/opt/name/etc` and `/usr/local/src/name/etc` are locators; `/etc/opt/name`
/// and user config/data counterparts are also deployed `etc` directories.
pub fn bases() -> Vec<(PathBuf, bool)> {
    let mut roots = [("/etc/opt", true), ("/opt", false), ("/usr/local/src", false)]
        .map(|(path, direct)| (path.into(), direct))
        .to_vec();
    if let Some(home) = local::home() {
        roots.push((home.join(".local/opt"), false));
    }
    if let Some(config) = local::config_home() {
        roots.push((config, true));
    }
    if let Some(data) = local::data_home() {
        roots.push((data.join("compfuzor/etc"), true));
    }
    roots
}

pub fn discover(bases: &[(PathBuf, bool)], warnings: &mut Vec<Warning>) -> Vec<Owner> {
    let mut by_etc = BTreeMap::new();
    for (base, direct) in bases {
        for entry in entries(base, warnings) {
            let name = entry.file_name().to_string_lossy().into_owned();
            let dir = entry.path();
            let candidate = if *direct { dir.clone() } else { dir.join("etc") };
            match fs::metadata(&candidate) {
                Ok(m) if m.is_dir() => match fs::canonicalize(&candidate) {
                    Ok(etc) => {
                        by_etc.entry(etc).or_insert((name, dir));
                    }
                    Err(_) => warnings.push(Warning {
                        path: candidate,
                        issue: "deployment etc unresolved",
                    }),
                },
                Ok(_) => (),
                Err(e) if matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => (),
                Err(_) => warnings.push(Warning {
                    path: candidate,
                    issue: "deployment etc unreadable",
                }),
            }
        }
    }
    by_etc
        .into_iter()
        .map(|(etc, (name, dir))| {
            let path = etc.join("compfuzor-runtime/catalog.json");
            let catalog = match local::json::<Catalog>(&path) {
                Ok(value) => Some(value),
                Err(e) if matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::NotADirectory) => None,
                Err(_) => {
                    warnings.push(Warning {
                        path: path.clone(),
                        issue: "catalog unreadable or invalid",
                    });
                    None
                }
            };
            match catalog {
                Some(value) => Owner {
                    etc,
                    name: value.deployment.name,
                    dir: value.deployment.dir.filter(|p| p.is_absolute()).unwrap_or(dir),
                    // Do not resolve a relative playbook marker through the cwd.
                    playbook: value.deployment.source.and_then(|s| s.playbook),
                    catalog: Some(path),
                    deployment_type: value.deployment.deployment_type.filter(|s| local::safe_stem(s)),
                    actions: value
                        .actions
                        .into_iter()
                        .filter_map(|a| a.action.filter(|s| local::safe_stem(s)))
                        .collect::<BTreeSet<_>>()
                        .into_iter()
                        .collect(),
                },
                None => Owner {
                    etc,
                    name,
                    dir,
                    playbook: None,
                    catalog: None,
                    actions: Vec::new(),
                    deployment_type: None,
                },
            }
        })
        .collect()
}

pub fn entries(path: &Path, warnings: &mut Vec<Warning>) -> Vec<fs::DirEntry> {
    match local::entries(path) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => Vec::new(),
        Err(_) => {
            warnings.push(Warning {
                path: path.into(),
                issue: "directory unreadable or not a directory",
            });
            Vec::new()
        }
    }
}

pub fn json_paths(dir: &Path, warnings: &mut Vec<Warning>) -> Vec<(String, PathBuf)> {
    entries(dir, warnings)
        .into_iter()
        .filter_map(|entry| {
            let name = entry.file_name();
            let name = name.to_str()?;
            let id = name.strip_suffix(".disabled").unwrap_or(name).strip_suffix(".json")?;
            crate::descriptor::valid_id(id).then(|| (id.into(), entry.path()))
        })
        .collect()
}

pub fn regular(path: &Path) -> bool {
    fs::metadata(path).is_ok_and(|m| m.is_file())
}
