#!/usr/bin/env python3
"""Rename XDG directories before activating the preferred map (stdlib only).

Dry run by default. Quiesce writers before --apply: this is a sequence of
same-filesystem renames, not a transaction or an online filesystem migration.
No copying, merging, recursive deletion, or edits to user-dirs.dirs occur.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys


class Unsafe(ValueError):
    """A key cannot be migrated without operator intervention."""


class Collision(Unsafe):
    """More than one real directory contains data."""


@dataclass
class Plan:
    key: str
    live: Path
    found: list[Path] = field(default_factory=list)
    empty: list[Path] = field(default_factory=list)
    donor: Path | None = None
    flip: str | None = None
    actions: list[str] = field(default_factory=list)
    status: str = "OK"


def relative_name(value: object) -> str:
    if not isinstance(value, str) or not value or any(ord(c) < 32 for c in value):
        raise ValueError(f"invalid HOME-relative directory name: {value!r}")
    path = PurePosixPath(value)
    if path.is_absolute() or any(part in ("", ".", "..") for part in value.split("/")):
        raise ValueError(f"invalid HOME-relative directory name: {value!r}")
    return value


def load_maps(path: Path) -> tuple[dict[str, str], dict[str, str], list[str]]:
    data = json.loads(path.read_text())
    targets, legacy = data["targets"], data["legacy"]
    if not isinstance(targets, dict) or not targets or not isinstance(legacy, dict):
        raise ValueError("map must contain nonempty targets and a legacy mapping")
    for key, name in targets.items():
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", key):
            raise ValueError(f"invalid XDG key: {key!r}")
        relative_name(name)
    # The legacy table covers ALL history; the declaration owns what is
    # actionable. Spellings for keys not (yet) declared are inert history:
    # dropped from the plan and reported, never an error.
    actionable: dict[str, str] = {}
    ignored: list[str] = []
    for name, key in legacy.items():
        relative_name(name)
        if key in targets:
            actionable[name] = key
        else:
            ignored.append(name)
    # No key may consume another key's path or a parent/child of any declared
    # path. Equality within one key is normal (e.g. doc is both old and new).
    owners: dict[str, str] = {}
    for name, key in [*((name, key) for key, name in targets.items()), *actionable.items()]:
        for other, owner in owners.items():
            if name == other and key != owner:
                raise ValueError(f"shared path across keys: {name}")
            if name != other and (PurePosixPath(name) in PurePosixPath(other).parents
                                  or PurePosixPath(other) in PurePosixPath(name).parents):
                raise ValueError(f"overlapping directory paths: {name}, {other}")
        owners[name] = key
    return targets, actionable, ignored


def kind(path: Path) -> str:
    try:
        mode = path.lstat().st_mode
    except FileNotFoundError:
        return "absent"
    if stat.S_ISLNK(mode):
        return "link"
    if stat.S_ISDIR(mode):
        return "dir"
    return "other"


def check_parents(path: Path, home: Path) -> None:
    for parent in path.parents:
        if parent == home:
            return
        state = kind(parent)
        if state not in ("absent", "dir"):
            raise Unsafe(f"parent is not a real directory: {parent}")
    raise Unsafe(f"path escapes HOME: {path}")


def populated(path: Path) -> bool:
    with os.scandir(path) as entries:
        return next(entries, None) is not None


def resolved_directory(path: Path) -> Path:
    try:
        target = path.resolve(strict=True)
    except (OSError, RuntimeError) as error:
        raise Unsafe(f"dangling/looping/unresolvable symlink: {path.name}") from error
    if not target.is_dir():
        raise Unsafe(f"symlink does not resolve to a directory: {path.name}")
    return target


def plan_key(home: Path, key: str, name: str, names: list[str]) -> Plan:
    live = home / name
    plan = Plan(key, live)
    candidates = list(dict.fromkeys([*(home / old for old in names), live]))
    for path in candidates:
        check_parents(path, home)
        state = kind(path)
        if path != live and state != "absent":
            plan.found.append(path)
        if state == "other":
            raise Unsafe(f"not a directory or symlink: {path.relative_to(home)}")

    real = [path for path in candidates if kind(path) == "dir"]
    full = [path for path in real if populated(path)]
    if len(full) > 1:
        raise Collision("populated real directories: " + ", ".join(str(p.relative_to(home)) for p in full))
    links = {path: resolved_directory(path) for path in candidates if kind(path) == "link"}
    if live in links:
        # Only flip when the entire real legacy directory is being promoted,
        # never a subdirectory or an unlisted/external symlink destination.
        if links[live] not in real or links[live] == live:
            raise Unsafe("live symlink does not resolve to a declared real legacy directory")
        plan.flip = os.readlink(live)

    for link, dest in links.items():
        if not any(dest == root or root in dest.parents for root in real):
            raise Unsafe(f"unrelated symlink (left untouched): {link.relative_to(home)} -> {dest}")

    if not real:
        plan.actions.append("no legacy exists; target creation waits for activation")
        return plan

    donor = full[0] if full else live if live in real else real[0]
    # If the live symlink points to an empty directory but another legacy has
    # content, the content donor wins; that empty directory becomes a compat
    # link like every other empty historical spelling.
    if donor != live:
        ancestor = live.parent
        while not ancestor.exists():
            ancestor = ancestor.parent
        if donor.stat().st_dev != ancestor.stat().st_dev:
            raise Unsafe("cross-filesystem rename refused; no copy fallback")
        if os.path.ismount(donor):
            raise Unsafe(f"mount-point source refused: {donor}")
        plan.donor = donor
        verb = "flip live symlink; rename" if plan.flip is not None else "rename over empty live dir" if live in real else "rename"
        plan.actions.append(f"{verb} {donor.relative_to(home)} -> {name}; compat {donor.relative_to(home)} -> {name}")

    plan.empty = [path for path in real if path not in (live, donor)]
    for path in plan.empty:
        plan.actions.append(f"empty {path.relative_to(home)} -> compat {name}")
    for link in links:
        if link != live:
            dest = links[link]
            note = "already migrated" if dest == live or live in dest.parents else "retained alias; resolves after rename"
            plan.actions.append(f"{link.relative_to(home)}: {note}")
    if not plan.actions:
        plan.actions.append("live real directory already in place; no legacy to migrate")
    return plan


def compat(path: Path, live: Path) -> None:
    # Relative symlinks preserve the HOME tree's relocatability.
    path.symlink_to(os.path.relpath(live, path.parent), target_is_directory=True)


def apply_plan(plan: Plan) -> None:
    live = plan.live
    if plan.donor is not None:
        live.parent.mkdir(parents=True, exist_ok=True)
        if kind(plan.donor) != "dir":
            raise Unsafe(f"source changed after preflight: {plan.donor}")
        if plan.flip is not None:
            if kind(live) != "link" or os.readlink(live) != plan.flip:
                raise Unsafe("live symlink changed after preflight")
            live.unlink()  # the validated alias being flipped, never data
            try:
                os.rename(plan.donor, live)
            except OSError:
                # Restore the exact alias on failure; never overwrite a path
                # another writer created in the meantime.
                if not os.path.lexists(live):
                    live.symlink_to(plan.flip, target_is_directory=True)
                raise
        else:
            # Atomic replacement of an empty target, or rename to an absent
            # target. rename refuses nonempty dirs and cross-device moves.
            os.rename(plan.donor, live)
        compat(plan.donor, live)
    for path in plan.empty:
        # rmdir, not recursive deletion: concurrent content makes this fail.
        path.rmdir()
        compat(path, live)
    # Check retained aliases too; a successful run promises working old paths.
    for path in plan.found:
        dest = resolved_directory(path)
        if dest != live and live not in dest.parents:
            raise Unsafe(f"post-migration alias does not resolve into live: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--map", type=Path, default=Path(__file__).with_name("migrate-dirs.json"), help="compiled preferred/legacy JSON map")
    parser.add_argument("--home", type=Path, default=Path.home(), help="HOME tree (default: $HOME)")
    parser.add_argument("--apply", action="store_true", help="perform renames; stop writers first")
    parser.add_argument("--skip-collisions", action="store_true", help="leave colliding keys untouched and accept those omissions (exit 0 unless another error)")
    args = parser.parse_args()
    try:
        targets, legacy, ignored = load_maps(args.map)
        home = args.home.resolve(strict=True)
        if not home.is_dir():
            raise ValueError("HOME must be an existing directory")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.error(str(error))

    print("APPLY (quiescent HOME required)" if args.apply else "DRY RUN (no changes)")
    print("KEY | LEGACY FOUND | LIVE | PLAN / NOTES")
    failed = False
    plans = []
    for key, name in sorted(targets.items()):
        names = [old for old, owner in legacy.items() if owner == key]
        # Include the target itself in the found column when it is a legacy
        # spelling, though it must never become its own compatibility link.
        found = [old for old in names if os.path.lexists(home / old)]
        try:
            plan = plan_key(home, key, name, names)
        except (Unsafe, OSError) as error:
            skipped = isinstance(error, Collision) and args.skip_collisions
            plan = Plan(key, home / name, status="SKIP COLLISION" if skipped else "FAIL")
            plan.actions = [f"{plan.status}: {error}"]
            failed |= not skipped
        plans.append(plan)
        print(f"{key} | {', '.join(found) or '-'} | {name} | {'; '.join(plan.actions)}")
    if ignored:
        print(f"ignored legacy spellings (key not declared; inert history): {', '.join(sorted(ignored))}")

    if args.apply:
        for plan in plans:
            if plan.status != "OK":
                continue
            try:
                apply_plan(plan)
            except (Unsafe, OSError) as error:
                failed = True
                print(f"{plan.key}: APPLY FAILED: {error}; inspect paths before retry", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
