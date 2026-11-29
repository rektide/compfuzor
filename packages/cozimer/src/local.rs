//! Bounded local reads and XDG inputs shared by the views.
use serde::de::DeserializeOwned;
use std::env;
use std::fs::{self, DirEntry, OpenOptions};
use std::io::{self, Read};
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Component, Path, PathBuf};

const FILE_LIMIT: u64 = 4 * 1024 * 1024;
const DIR_LIMIT: usize = 16_384;

pub fn load(path: &Path) -> io::Result<String> {
    let check = |meta: fs::Metadata| {
        if meta.is_file() && meta.len() <= FILE_LIMIT {
            Ok(())
        } else {
            Err(io::Error::other("expected a regular file of at most 4 MiB"))
        }
    };
    check(fs::metadata(path)?)?;
    // If the name races to a FIFO after stat, opening it must not block.
    let file = OpenOptions::new().read(true).custom_flags(libc::O_NONBLOCK).open(path)?;
    check(file.metadata()?)?;
    let mut buf = String::new();
    file.take(FILE_LIMIT + 1).read_to_string(&mut buf)?;
    if buf.len() as u64 > FILE_LIMIT {
        return Err(io::Error::other("file exceeded 4 MiB"));
    }
    Ok(buf)
}

pub fn json<T: DeserializeOwned>(path: &Path) -> io::Result<T> {
    // A decoder's error can include an offending value. Never echo it.
    serde_json::from_str(&load(path)?).map_err(|_| io::Error::other("invalid JSON or document shape"))
}

pub fn entries(path: &Path) -> io::Result<Vec<DirEntry>> {
    let mut entries = fs::read_dir(path)?.take(DIR_LIMIT + 1).collect::<io::Result<Vec<_>>>()?;
    if entries.len() > DIR_LIMIT {
        return Err(io::Error::other("directory exceeded entry limit"));
    }
    entries.sort_by_cached_key(|entry| entry.file_name().to_string_lossy().encode_utf16().collect::<Vec<_>>());
    Ok(entries)
}

pub fn absolute_env(key: &str) -> Option<PathBuf> {
    env::var_os(key).map(PathBuf::from).filter(|p| p.is_absolute())
}

pub fn home() -> Option<PathBuf> {
    absolute_env("HOME")
}

pub fn config_home() -> Option<PathBuf> {
    absolute_env("XDG_CONFIG_HOME").or_else(|| home().map(|p| p.join(".config")))
}

pub fn data_home() -> Option<PathBuf> {
    absolute_env("XDG_DATA_HOME").or_else(|| home().map(|p| p.join(".local/share")))
}

/// Node path.resolve semantics for already-absolute Linux paths; do not follow links.
pub fn normalize(path: &Path) -> PathBuf {
    let mut result = PathBuf::new();
    for part in path.components() {
        match part {
            Component::ParentDir => {
                result.pop();
            }
            Component::CurDir => (),
            _ => result.push(part),
        }
    }
    result
}

pub fn safe_stem(s: &str) -> bool {
    s.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
}

pub fn label(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    for c in value.chars() {
        if c.is_control() {
            result.extend(c.escape_default());
        } else {
            result.push(c);
        }
    }
    result
}

pub fn path_label(path: &Path) -> String {
    label(&path.to_string_lossy())
}

pub fn optional_path(path: Option<&Path>) -> String {
    path.map(path_label).unwrap_or_else(|| "-".into())
}

pub fn write_json(out: &mut impl io::Write, rows: &impl serde::Serialize) -> io::Result<()> {
    serde_json::to_writer_pretty(&mut *out, rows)?;
    writeln!(out)
}
