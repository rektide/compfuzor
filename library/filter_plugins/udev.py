"""Compile udev rule publication and explicitly selected device retriggers."""

from collections.abc import Mapping
from pathlib import PurePosixPath
import re
import shlex

from ansible.errors import AnsibleFilterError


_RULE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*\.rules\Z")
_ACTIONS = {"add", "remove", "change", "move", "online", "offline", "bind", "unbind"}
_SELECTORS = {"subsystem": "--subsystem-match", "property": "--property-match", "sysname": "--sysname-match"}


def _text(value, label):
    if not isinstance(value, str) or not value or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise AnsibleFilterError(f"udev: {label} must be a non-empty single-line string")
    return value


def _absolute(value, label):
    value = _text(value, label)
    if not value.startswith("/") or ".." in PurePosixPath(value).parts:
        raise AnsibleFilterError(f"udev: {label} must be an absolute path without traversal")
    return value.rstrip("/") or "/"


def udev_compile(rules, triggers, etc, rules_dir="/etc/udev/rules.d"):
    """Rules are {name, content|src, raw?}; triggers are selector maps."""
    if not isinstance(rules, list) or not isinstance(triggers, list):
        raise AnsibleFilterError("udev: UDEV_RULES and UDEV_TRIGGERS must be lists")
    etc = _absolute(etc, "ETC")
    rules_dir = _absolute(rules_dir, "UDEV_RULES_DIR")
    files, links, names = [], [], set()
    for row in rules:
        if not isinstance(row, Mapping) or set(row) - {"name", "content", "src", "raw"}:
            raise AnsibleFilterError("UDEV_RULES: expected only name, content or src, and optional raw")
        name = row.get("name")
        if not isinstance(name, str) or not _RULE.fullmatch(name) or ".." in name:
            raise AnsibleFilterError(f"UDEV_RULES: invalid .rules basename: {name!r}")
        if name in names:
            raise AnsibleFilterError(f"UDEV_RULES: duplicate basename: {name}")
        names.add(name)
        if ("content" in row) == ("src" in row):
            raise AnsibleFilterError(f"UDEV_RULES {name}: supply exactly one of content or src")
        if "content" in row:
            if not isinstance(row["content"], str) or not row["content"].strip() or "\x00" in row["content"]:
                raise AnsibleFilterError(f"UDEV_RULES {name}: content must be non-empty text without NUL")
            if "raw" in row:
                raise AnsibleFilterError(f"UDEV_RULES {name}: raw requires src")
        else:
            _text(row["src"], f"UDEV_RULES {name} src")
            if "raw" in row and not isinstance(row["raw"], bool):
                raise AnsibleFilterError(f"UDEV_RULES {name}: raw must be boolean")
        files.append(dict(row) | {"mode": "0644"})
        links.append({
            "src": f"{etc}/{name}", "dest": f"{rules_dir}/{name}",
            "scope": "system", "policy": "replace", "compose": False,
        })

    commands = []
    for row in triggers:
        if not isinstance(row, Mapping) or set(row) - {"action", "path", *_SELECTORS}:
            raise AnsibleFilterError("UDEV_TRIGGERS: expected action, subsystem, property, sysname, or path fields")
        action = row.get("action", "add")
        if not isinstance(action, str) or action not in _ACTIONS:
            raise AnsibleFilterError("UDEV_TRIGGERS: invalid action")
        argv = ["trigger", f"--action={action}"]
        for key, flag in _SELECTORS.items():
            if key in row:
                argv.append(f"{flag}={_text(row[key], 'UDEV_TRIGGERS ' + key)}")
        if "path" in row:
            path = _absolute(row["path"], "UDEV_TRIGGERS path")
            if not path.startswith("/sys/"):
                raise AnsibleFilterError("UDEV_TRIGGERS: path must select a device below /sys/")
            argv.append(path)
        if len(argv) == 2:
            raise AnsibleFilterError("UDEV_TRIGGERS: select devices; unfiltered host-wide triggers are not implicit")
        commands.append("$SUDO_CMD udevadm " + shlex.join(argv))

    bins = []
    if links:
        ids = ",".join("system:" + link["dest"] for link in links)
        bins.append({
            "name": "install-udev.sh", "run": False, "basedir": False,
            "deployment_rooted": True, "bypass": ["LINK"],
            "content": '\n'.join([
                '# Publish only this subsystem\'s rules; never reload or trigger here.',
                'if [ ! -x "$DIR/bin/links.mjs" ]; then',
                '  echo "udev: LINKS runtime missing; render without LINKS_BYPASS to publish rules" >&2',
                '  exit 1',
                'fi',
                '"$DIR/bin/links.mjs" apply --scope system --id ' + shlex.quote(ids),
            ]) + '\n',
        })
    if links or commands:
        bins.append({
            "name": "apply-udev.sh", "run": False, "basedir": False,
            "deployment_rooted": True,
            "content": '\n'.join([
                '# Explicit activation only: reload, then the declared device selections.',
                'SUDO_CMD="sudo"; [ "$(id -u)" = "0" ] && SUDO_CMD=""',
                '$SUDO_CMD udevadm control --reload-rules',
                *commands,
            ]) + '\n',
        })
    return {"files": files, "links": links, "bins": bins}


class FilterModule:
    def filters(self):
        return {"udev_compile": udev_compile}
