"""Hex control adapter for Compfuzor CONFIGS; never edits Hex's data files."""

import argparse
import json
from pathlib import Path
import subprocess
import sys

from config_live import plan_settings, report


def run(*args, data=None, hint=""):
    result = subprocess.run(args, input=data, capture_output=True, text=True, timeout=60)
    if result.returncode:
        details = "\n".join(part.strip() for part in (result.stderr, result.stdout) if part.strip())
        raise ValueError(f"{Path(args[0]).name} {args[1]} failed (exit {result.returncode}): {details}{hint}")
    return result.stdout


def settings_plan(args):
    # Always compile a fresh candidate. Neither status nor apply needs to
    # publish it, and a stale staged settings.json isn't the source of truth.
    desired = json.loads(run(args.root / "bin/config-assemble.sh",
                             "--context", "canonical", "--stdout", "settings"))
    if not isinstance(desired, dict) or not desired:
        raise ValueError("settings facets must assemble to a nonempty JSON object")
    if args.keys:
        unknown = set(args.keys) - desired.keys()
        if unknown:
            raise ValueError("not declared in the settings facets: " + ", ".join(sorted(unknown)))
        desired = {key: desired[key] for key in args.keys}
    # Support only the declared DOCUMENTS prefix on path values. In particular,
    # prompts, replacements and literal $ in paths never go through a shell.
    registry = {row["key"]: row for row in live(args, "settings", "list")["settings"]}
    prefix = "$(xdg-user-dir DOCUMENTS)"
    paths = [key for key, value in desired.items() if registry.get(key, {}).get("kind") == "path"
             and isinstance(value, str) and (value == prefix or value.startswith(prefix + "/"))]
    if paths:
        documents = run("xdg-user-dir", "DOCUMENTS").removesuffix("\n")
        if not Path(documents).is_absolute():
            raise ValueError("xdg-user-dir DOCUMENTS did not return an absolute path")
        for key in paths:
            desired[key] = documents.rstrip("/") + desired[key][len(prefix):] or "/"
    return desired, registry


def live(args, *command, data=None):
    return json.loads(run(args.hex, *command, "--json", data=data,
                          hint="\nRun these tools as the desktop user while Hex is running."))


def compare_settings(args, desired, registry):
    return plan_settings(
        desired, {key: row["value"] for key, row in registry.items()},
        deferred={key: "not implemented by Hex on this OS" for key in args.deferred},
        blocked={key: "not writable or available on this host" for key, row in registry.items()
                 if not (row["writable"] and row["available"])},
    )


def vocabulary_source(path):
    if path is None:
        return []
    try:
        terms = json.loads(path.read_text(encoding="utf-8"))["terms"]
    except FileNotFoundError:
        return []
    if not isinstance(terms, list):
        raise ValueError("vocabulary terms must be an array")
    result = []
    for entry in terms:
        # Match Hex's whitespace and case normalization. The CLI takes a
        # comma-separated spelling list, so commas in spellings aren't representable.
        term = " ".join(entry["term"].split())
        spellings = entry.get("sounds_like", [])
        if not term or not isinstance(spellings, list) or any(
            not isinstance(s, str) or "," in s or not s.strip() for s in spellings
        ):
            raise ValueError(f"invalid vocabulary entry for {term!r}")
        cleaned = [" ".join(s.split()) for s in spellings]
        result.append((term, [s for s in cleaned if s.lower() != term.lower()]))
    return result


def vocabulary_plan(args, terms):
    if not terms:
        return []
    actual = {row["term"].lower(): row["sounds_like"] for row in live(args, "vocabulary", "list")["entries"]}
    rows = []
    for term, spellings in terms:
        existing = actual.get(term.lower())
        known = {s.lower() for s in existing or []}
        missing = [s for s in spellings if s.lower() not in known]
        rows.append({"kind": "vocabulary", "key": term, "desired": spellings,
                     "actual": existing, "missing_spellings": missing,
                     "status": "drift" if existing is None or missing else "match"})
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--hex", type=Path, required=True)
    parser.add_argument("--vocabulary", type=Path)
    parser.add_argument("--deferred", type=json.loads, default=[])
    commands = parser.add_subparsers(dest="command", required=True)
    status = commands.add_parser("status", help="inspect desired vs. live settings and vocabulary")
    status.add_argument("--json", action="store_true")
    status.add_argument("--unmanaged", action="store_true", help="list live setting keys not owned by facets")
    apply = commands.add_parser("apply-settings", help="apply and verify declared settings")
    apply.add_argument("keys", metavar="KEY", nargs="*", help="apply only these declared keys (default: all)")
    commands.add_parser("apply-vocabulary", help="add and verify declared terms and spellings")
    args = parser.parse_args()
    try:
        if args.command == "apply-vocabulary":
            terms = vocabulary_source(args.vocabulary)
            for row in vocabulary_plan(args, terms):
                if row["status"] == "drift":
                    spellings = row["missing_spellings"]
                    options = [f"--sounds-like={','.join(spellings)}"] if spellings else []
                    run(args.hex, "vocabulary", "add", *options, "--json", "--", row["key"])
            return report(vocabulary_plan(args, terms))
        args.keys = getattr(args, "keys", [])
        desired, registry = settings_plan(args)
        rows = compare_settings(args, desired, registry)
        if args.command == "status":
            return report(rows + vocabulary_plan(args, vocabulary_source(args.vocabulary)), as_json=args.json,
                          unmanaged=sorted(registry.keys() - desired.keys()) if args.unmanaged else None)
        if any(row["status"] == "error" for row in rows):
            return report(rows)
        changes = {row["key"]: row["desired"] for row in rows if row["status"] == "drift"}
        if changes:
            # Hex validates and commits a batch, or rejects it as a whole.
            # Only send drifted keys (some platform-inert Labs reject even no-ops).
            live(args, "settings", "apply", "-", data=json.dumps(changes, allow_nan=False))
            registry = {row["key"]: row for row in live(args, "settings", "list")["settings"]}
            rows = compare_settings(args, desired, registry)
        return report(rows)
    except (OSError, ValueError, KeyError, AttributeError, TypeError, subprocess.TimeoutExpired) as exc:
        print(f"hex config: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
