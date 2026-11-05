"""Bin helper resolution for compfuzor.

``resolve_helper_specs`` accepts names or name/args records, merges argument
data, and delegates helper identity/order/implications to cfmerge's fixed
``helpers`` preset. ``resolve_helpers`` retains the names-only view. The caller
(``files/_bin``) owns bypass and nuclear (``helpers: false``) policy.

``helper_comment`` formats the ``# <name> helper: <description>`` line
emitted before each helper inclusion in generated bin scripts.
"""
from __future__ import annotations

import os
import sys

from ansible.template import accept_args_markers
from ansible.errors import AnsibleFilterError
from collections.abc import Mapping, Sequence

_PLUGIN_DIR = os.path.abspath(os.path.dirname(__file__))
if _PLUGIN_DIR not in sys.path:
    sys.path.insert(0, _PLUGIN_DIR)

from cfmerge import run_value_preset  # noqa: E402

# Hardcoded one-line descriptions, emitted as `# <name> helper: <description>`
# before each inclusion by files/_bin.
HELPERS_DESCRIPTIONS: dict[str, str] = {
    "env": "default $DIR and source env.export",
    "setopts": "strict shell (errexit/nounset/pipefail) + nullglob, save/restore",
    "loud": "progress gate + xtrace at V>2",
    "report": "action progress + skip messaging",
    "guard": "guard evaluator + COMPFUZOR_*_BYPASS predicates",
    "misebin": "argument-configured real tool selection and sudo-safe pins",
}

@accept_args_markers
def resolve_helpers(layers):
    """Resolve caller-prepared helper layers through the ``helpers`` preset.

    The caller owns field policy: default helpers, ``base_helpers``, bypass
    implications, author helpers, and the nuclear ``helpers: false`` branch.
    This filter only applies the central fixed preset: concatenate, dedupe,
    imply dependencies, and canonicalize allowed helper names.

    Args:
        layers: Explicit ordered helper layers. Top-level ``False``, ``None``,
            and Ansible undefined values contribute nothing.

    Returns:
        Canonically ordered helper names.
    """
    return [spec["name"] for spec in resolve_helper_specs(layers)]


@accept_args_markers
def resolve_helper_specs(layers):
    """Strings or {name, args} records; later argument keys override earlier.

    Helper order/implications still belong to cfmerge. Argument dictionaries
    are data passed to each template as helper_args, never shell fragments.
    """
    records = {}
    names = []
    for layer in layers:
        if layer is None or layer is False or type(layer).__name__.endswith("Undefined"):
            continue
        entries = layer if isinstance(layer, Sequence) and not isinstance(layer, str) else [layer]
        for entry in entries:
            if isinstance(entry, str):
                name, args = entry, {}
            elif isinstance(entry, Mapping) and set(entry) <= {"name", "args"}:
                name, args = entry.get("name"), entry.get("args", {})
                if not isinstance(name, str) or not isinstance(args, Mapping):
                    raise AnsibleFilterError("helpers: records require string name and mapping args")
            else:
                raise AnsibleFilterError("helpers: expected a name or {name, args}")
            names.append(name)
            previous = records.setdefault(name, {})
            # Named tool selections compose across base/author layers too.
            for key, value in args.items():
                if key == "tools" and isinstance(value, Mapping):
                    previous[key] = {**previous.get(key, {}), **value}
                else:
                    previous[key] = value
    ordered = run_value_preset([names], preset="helpers")
    return [{"name": name, "args": records.get(name, {})} for name in ordered]


def helper_comment(name):
    """Format the ``# <name> helper: <description>`` line emitted before each
    helper inclusion in files/_bin."""
    desc = HELPERS_DESCRIPTIONS.get(name)
    if desc:
        return f"# {name} helper: {desc}"
    return f"# {name} helper"


class FilterModule(object):
    def filters(self):
        return {
            "resolve_helpers": resolve_helpers,
            "resolve_helper_specs": resolve_helper_specs,
            "helper_comment": helper_comment,
        }
