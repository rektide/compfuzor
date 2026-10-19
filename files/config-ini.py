#!/usr/bin/env python3
"""INI key upsert against an existing output file, preserving foreign lines.

The assembler starts from the current output (if any), merges declared
drop-in entries into one key, and records its contribution in an attribution
marker above that key. Removal is not inferred from disappearing drop-ins;
the marker is tracking for a future deliberate prune, not a lease.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import sys


def fail(message: str) -> None:
    print(f"config ini-upsert: {message}", file=sys.stderr)
    raise SystemExit(1)


def dropin_entries(text: str) -> list[str]:
    entries = []
    for line in text.splitlines():
        row = line.strip()
        if not row or row.startswith("#"):
            continue
        entries.append(row)
    return entries


def main() -> None:
    if len(sys.argv) != 2:
        fail("usage: ini.py SETTINGS_JSON")
    try:
        settings = json.loads(sys.argv[1])
    except ValueError as error:
        fail(f"invalid settings document: {error}")
    if not isinstance(settings, dict) or "key" not in settings:
        fail("settings require a key")
    group = settings.get("group")
    key = settings["key"]
    separator = settings.get("separator")
    flags = settings.get("flags")

    contributions: list[tuple[str, list[str]]] = []
    manifest = Path(os.environ["CONFIG_INPUTS_FILE"])
    for row in manifest.read_text(errors="surrogateescape").splitlines():
        _kind, identity, path, _block = row.split("\t", 3)
        entries = dropin_entries(Path(path).read_text(errors="surrogateescape"))
        if separator is None and len(entries) > 1:
            fail(f"{identity}: value drop-ins contribute at most one line")
        contributions.append((identity, entries))

    declared: list[str] = []
    value: str | None = None
    if separator is None:
        for _identity, entries in contributions:
            if entries:
                value = entries[-1]
    else:
        for identity, entries in contributions:
            for entry in entries:
                if separator in entry:
                    fail(f"{identity}: entry {entry!r} contains separator {separator!r}")
                if entry not in declared:
                    declared.append(entry)

    candidate = Path(os.environ["CONFIG_CANDIDATE"])
    text = candidate.read_text(errors="surrogateescape") if candidate.exists() else ""
    lines = text.splitlines(keepends=True)

    marker_re = re.compile(
        "^#\\s*" + re.escape(f"compfuzor ini-upsert [{group or ''}]/{key} contributed=")
    )
    key_re = re.compile(re.escape(key) + r"\[[^\]]*\]")

    target_index = None
    target_form = None
    target_value = None
    current: str | None = None
    seen_groups: set[str] = set()
    marker_lines: set[int] = set()
    for index, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("[") and stripped.endswith("]"):
            current = stripped[1:-1]
            seen_groups.add(current)
            continue
        if marker_re.match(stripped):
            marker_lines.add(index)
            continue
        if not stripped or stripped[0] in "#;":
            continue
        head, assignment, raw_value = stripped.partition("=")
        if not assignment:
            continue
        head = head.strip()
        if (group or None) == current and (head == key or key_re.fullmatch(head)):
            target_index = index
            target_form = head
            target_value = raw_value.strip()

    if separator is None:
        new_value = value
    else:
        existing = [entry.strip() for entry in (target_value or "").split(separator)]
        existing = [entry for entry in existing if entry]
        merged = existing + [entry for entry in declared if entry not in existing]
        new_value = separator.join(merged)

    output: list[str] = []
    wrote = False
    for index, line in enumerate(lines):
        if index in marker_lines:
            continue
        if index != target_index:
            output.append(line)
            continue
        if new_value is not None and target_value != new_value:
            output.append(f"{target_form}={new_value}\n")
        else:
            output.append(line)
        if new_value is not None:
            output.insert(len(output) - 1, marker_line_for(group, key, separator, declared, value))
        wrote = True
    if new_value is not None and not wrote:
        if output and not output[-1].endswith("\n"):
            output[-1] += "\n"
        if group is not None and group not in seen_groups:
            output.append(f"[{group}]\n")
        output.append(marker_line_for(group, key, separator, declared, value))
        form = key + (flags or "")
        output.append(f"{form}={new_value}\n")

    candidate.write_text("".join(output), errors="surrogateescape")


def marker_line_for(group, key, separator, declared, value) -> str:
    contributed = separator.join(declared) if separator is not None else (value or "")
    return f"# compfuzor ini-upsert [{group or ''}]/{key} contributed={contributed}\n"


if __name__ == "__main__":
    main()
