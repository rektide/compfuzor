//! Test-only isolated trees under the disk-backed scratch directory.
use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub struct Tree(PathBuf);
impl Tree {
    pub fn new(prefix: &str) -> Self {
        let dir = crate::local::home()
            .expect("absolute HOME for fixture scratch")
            .join(".cache/opencode/tmp/cozimer-scope0");
        fs::create_dir_all(&dir).unwrap();
        let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let root = dir.join(format!("{prefix}-{}-{nonce}", std::process::id()));
        fs::create_dir(&root).unwrap();
        Self(root)
    }
    pub fn path(&self) -> &Path {
        &self.0
    }
}
impl Drop for Tree {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}
