//! Read Compfuzor's block-in-file envelopes, not the Zsh language.
use std::path::Path;

#[derive(Default, Debug)]
pub struct Block<'a> {
    pub id: &'a str,
    pub start: usize,
    pub end: usize,
    pub source: Option<&'a Path>,
    pub modules: Vec<&'a str>,
    pub other_text: bool,
}

#[derive(Default)]
pub struct Assembly<'a> {
    pub blocks: Vec<Block<'a>>,
    pub unmarked_text: bool,
}

// Show a simple module name or path. Never echo a URL, an expression or the
// rest of the declaration (e.g. arguments to --on-pull or --cmd).
fn module_label(word: &str) -> &str {
    if !word.is_empty() && !word.starts_with('-') && word.bytes().all(|c| c.is_ascii_alphanumeric() || b"_./-".contains(&c)) {
        word
    } else {
        "(expression or URL)"
    }
}

pub fn parse<'a>(lane: &str, text: &'a str) -> Result<Assembly<'a>, String> {
    let mut result = Assembly::default();
    let mut lines = text.lines().enumerate().peekable();
    let prefix = format!("# {lane}/{lane}.d/");
    while let Some((i, line)) = lines.next() {
        let Some(id) = line.strip_prefix(&prefix).and_then(|s| s.strip_suffix(" start")) else {
            result.unmarked_text |= is_code(line);
            continue;
        };
        let mut block = Block {
            id,
            start: i + 1,
            ..Default::default()
        };
        if let Some(src) = lines.peek().and_then(|(_, l)| l.strip_prefix("# source: ")) {
            block.source = Some(Path::new(src));
            lines.next();
        }
        let end = format!("{prefix}{id} end");
        for (j, line) in lines.by_ref() {
            if line == end {
                block.end = j + 1;
                break;
            }
            if line.starts_with(&prefix) && line.ends_with(" start") {
                break;
            }
            if !is_code(line) {
                continue;
            }
            let mut words = line.split_whitespace();
            if words.next() == Some("zmodule") {
                block.modules.push(module_label(words.next().unwrap_or_default()));
            } else {
                block.other_text = true;
            }
        }
        if block.end == 0 {
            return Err(format!("unclosed contribution block at line {}", i + 1));
        }
        result.blocks.push(block);
    }
    Ok(result)
}

fn is_code(line: &str) -> bool {
    let s = line.trim();
    !s.is_empty() && !s.starts_with('#')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicates_tombstone_and_opaque_text_remain_distinct() {
        let header = "# zimrc/zimrc.d/0/x start\n# source: /some/import\n";
        let end = "# zimrc/zimrc.d/0/x end\n";
        let text = format!("outside\n{header}zmodule /demo\nzmodule /demo\n{end}{header}# removed\n{end}{header}eval something\n{end}");
        let a = parse("zimrc", &text).unwrap();
        assert!(a.unmarked_text);
        assert_eq!(a.blocks[0].modules, ["/demo", "/demo"]);
        assert_eq!((a.blocks[0].start, a.blocks[0].end), (2, 6));
        assert_eq!(a.blocks[0].source, Some(Path::new("/some/import")));
        assert!(a.blocks[1].modules.is_empty() && !a.blocks[1].other_text);
        assert!(a.blocks[2].other_text);
    }

    #[test]
    fn malformed_block_does_not_capture_a_later_source() {
        assert!(parse("zimrc", "# zimrc/zimrc.d/0/a start\n# zimrc/zimrc.d/0/b start\n# zimrc/zimrc.d/0/a end").is_err());
    }
}
