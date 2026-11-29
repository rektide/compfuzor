mod account;
mod available;
mod deployment;
mod descriptor;
#[cfg(test)]
mod fixture;
mod local;
mod registry;
mod zim;

use clap::{Args, Parser, Subcommand};
use local::{label, load, path_label};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

#[derive(Parser)]
#[command(version, about)]
struct Cli {
    #[command(subcommand)]
    command: View,
}

#[derive(Subcommand)]
enum View {
    /// Browse source-marked blocks in assembled Zim files.
    Zim(ZimArgs),
    /// Inspect rendezvous registration in both scopes.
    Registry(RegistryArgs),
    /// Show deployed payloads and offers, registrations and current-account evidence.
    Available(AvailableArgs),
}

#[derive(Args)]
struct ZimArgs {
    /// Show matching contributions with their source and resolved import paths.
    filter: Option<String>,
    /// Directory containing zimenv and zimrc [default: $XDG_CONFIG_HOME/zsh or ~/.config/zsh].
    #[arg(long)]
    config_dir: Option<PathBuf>,
}

#[derive(Args)]
struct RegistryArgs {
    /// Collection path or Compfuzor alias [default: all seven known collections].
    #[arg(value_name = "COLLECTION")]
    collection: Option<String>,
    /// Limit to one registry scope.
    #[arg(long)]
    scope: Option<registry::Scope>,
    /// Read roots directly or ask Compfuzor's runtime.
    #[arg(long, value_enum, default_value = "direct")]
    source: registry::Witness,
    /// Trusted absolute Compfuzor runtime entry to run with Node (runtime source only).
    #[arg(long)]
    runtime: Option<PathBuf>,
    /// Render the same observations as JSON.
    #[arg(long)]
    json: bool,
}

#[derive(Args)]
struct AvailableArgs {
    /// Limit discovery to one configuration kind.
    #[arg(long)]
    kind: Option<available::Kind>,
    /// Override this account's Zim directory with an absolute path.
    #[arg(long)]
    zim_dir: Option<PathBuf>,
    /// Render the same evidence rows as JSON.
    #[arg(long)]
    json: bool,
}

fn available_view(args: AvailableArgs) -> io::Result<bool> {
    if args.zim_dir.as_ref().is_some_and(|p| !p.is_absolute()) {
        return Err(io::Error::other("--zim-dir must be absolute"));
    }
    let listing = available::inspect(args.kind, account::Account::current(args.zim_dir));
    listing.write(&mut io::stdout().lock(), args.json)?;
    Ok(listing.complete())
}

fn runtime_entry(explicit: Option<PathBuf>) -> io::Result<Option<PathBuf>> {
    let entry = explicit.or_else(|| std::env::var_os("COZIMER_RUNTIME").map(PathBuf::from));
    if let Some(p) = entry {
        if !p.is_absolute() || !fs::metadata(&p).is_ok_and(|m| m.is_file()) {
            return Err(io::Error::other("runtime entry must be an absolute regular-file path"));
        }
        return Ok(Some(p));
    }
    Ok(local::home()
        .map(|home| home.join("src/compfuzor/files/runtime/compfuzor-runtime.ts"))
        .filter(|p| fs::metadata(p).is_ok_and(|m| m.is_file())))
}

fn registry_view(args: RegistryArgs) -> io::Result<bool> {
    let via_runtime = args.source == registry::Witness::Runtime;
    if !via_runtime && args.runtime.is_some() {
        return Err(io::Error::other("--runtime requires --source runtime"));
    }
    let inputs: Vec<_> = match args.collection.as_deref() {
        Some(n) => match registry::collection(n) {
            Some(c) => vec![(c.path, Some(c))],
            None if via_runtime => return Err(io::Error::other("runtime supports only the seven known collections")),
            None if registry::valid_collection(n) => vec![(n, None)],
            None => return Err(io::Error::other("expected a safe relative collection path ending in .d")),
        },
        None => registry::COLLECTIONS.into_iter().map(|c| (c.path, Some(c))).collect(),
    };
    let entry = if via_runtime { runtime_entry(args.runtime)? } else { None };
    let scopes = args.scope.as_slice();
    let mut snapshots = Vec::new();
    for (name, c) in inputs {
        for &scope in if scopes.is_empty() { registry::Scope::BOTH.as_slice() } else { scopes } {
            snapshots.push(if via_runtime {
                registry::runtime(entry.as_deref(), c.expect("runtime collection"), scope)
            } else {
                registry::direct(name, c.map(|c| c.domain), scope)
            });
        }
    }
    let complete = snapshots.iter().all(|s| s.complete);
    registry::Listing {
        witness: args.source,
        snapshots,
    }
    .write(&mut io::stdout().lock(), args.json)?;
    Ok(complete)
}

fn browse(out: &mut impl Write, dir: &Path, lane: &str, filter: Option<&str>) -> io::Result<usize> {
    let path = dir.join(lane);
    let text = load(&path)?;
    let parsed = zim::parse(lane, &text).map_err(io::Error::other)?;
    writeln!(out, "\n{} — {} assembled blocks", path_label(&path), parsed.blocks.len())?;
    if parsed.unmarked_text {
        writeln!(out, "  also contains shell text outside recognized blocks")?;
    }
    let mut n = 0;
    for block in parsed.blocks {
        // Never resolve a relative source marker against the browser's cwd.
        let source = block.source.filter(|p| p.is_absolute());
        let link = source.and_then(|p| fs::read_link(p).ok());
        let resolved = source.map(fs::canonicalize);
        let mut paths = block
            .source
            .into_iter()
            .chain(link.as_deref())
            .chain(resolved.as_ref().and_then(|r| r.as_deref().ok()));
        if filter.is_some_and(|f| !block.id.contains(f) && !block.modules.iter().any(|s| s.contains(f)) && !paths.any(|p| p.to_string_lossy().contains(f))) {
            continue;
        }
        n += 1;
        let mut what = block.modules.join(", ");
        if block.other_text {
            if !what.is_empty() {
                what.push_str("; ");
            }
            what.push_str("shell text");
        } else if what.is_empty() {
            what.push_str("comments/blank only");
        }
        writeln!(out, "  {lane}:{:<4} {:<40} {}", block.start, label(block.id), what)?;
        if filter.is_some() {
            writeln!(out, "    block:  {}:{}–{}", path_label(&path), block.start, block.end)?;
            writeln!(
                out,
                "    source: {}",
                block.source.map(path_label).unwrap_or_else(|| "(no source marker)".into())
            )?;
            if let Some(p) = link {
                writeln!(out, "    link:   {}", path_label(&p))?;
            }
            match resolved {
                Some(Ok(p)) => writeln!(out, "    file:   {}", path_label(&p))?,
                Some(Err(e)) => writeln!(out, "    file:   unresolved ({e})")?,
                None if block.source.is_some() => writeln!(out, "    file:   source marker is not an absolute path")?,
                None => (),
            }
        }
    }
    Ok(n)
}

fn main() -> ExitCode {
    match Cli::parse().command {
        View::Zim(args) => zim_view(args),
        View::Registry(args) => result_code(registry_view(args)),
        View::Available(args) => result_code(available_view(args)),
    }
}

fn result_code(result: io::Result<bool>) -> ExitCode {
    match result {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(2),
        Err(e) if e.kind() == io::ErrorKind::BrokenPipe => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("cozimer: {}", label(&e.to_string()));
            ExitCode::FAILURE
        }
    }
}

fn zim_view(args: ZimArgs) -> ExitCode {
    let Some(dir) = args.config_dir.or_else(|| local::config_home().map(|p| p.join("zsh"))) else {
        eprintln!("Pass --config-dir when no config home is available.");
        return ExitCode::FAILURE;
    };
    let mut lanes = 0;
    let mut matched = 0;
    let mut failed = false;
    for lane in ["zimenv", "zimrc"] {
        match browse(&mut io::stdout().lock(), &dir, lane, args.filter.as_deref()) {
            Ok(n) => {
                lanes += 1;
                matched += n;
            }
            Err(e) if e.kind() == io::ErrorKind::BrokenPipe => return ExitCode::SUCCESS,
            Err(e) => {
                eprintln!("{}: {e}", path_label(&dir.join(lane)));
                failed |= e.kind() != io::ErrorKind::NotFound;
            }
        }
    }
    if lanes == 0 || failed {
        return ExitCode::FAILURE;
    }
    if matched == 0
        && let Err(e) = writeln!(io::stdout().lock(), "No matching marked contributions.")
        && e.kind() != io::ErrorKind::BrokenPipe
    {
        eprintln!("Output: {e}");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
