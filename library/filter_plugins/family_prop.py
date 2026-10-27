"""prop_for: resolve the effective family PROP for a filesystem path.

Compfuzor's DIRSET families (ETC, SRV, OPT, ...) each materialize under a
root (``<UPPER>S_DIR/NAME`` — the compiled ``materialized_root``) and may
declare a family PROP (``<UPPER>_PROP``) holding mode/owner/group policy
for that tree. Directory creation does not always run from the family that
owns the tree, though:

- the DIR-rooted FILES pseudo-family loops over DIRS entries that
  subsystems contribute as ABSOLUTE paths into other families' trees
  (CONFIG adds the output's parent dir — often the ETC root itself — plus
  its remote input dirs), and
- fs_base/link_plan create DIR, which for e.g. etc-typed playbooks IS a
  family root.

Those writers resolved mode from their own family's prop — or bare
DIRMODE — silently re-moding an existing deployment tree that declares its
own policy. That was the 2026-10-27 kanata incident: a live render applied
DIRMODE 0770 to the existing /etc/opt/kanata-main (and /etc/opt/kanata-
caps-main) even though the playbooks declare ETC_PROP.mode 0755, and
kanata.service crash-looped until a manual chmod.

``_vals.prop|prop_for(path)`` returns the prop of the family whose
materialized root OWNS the path, merged over the creating family's prop:
owner-family keys win, owner keys it does not declare fall through to the
creating family, and a path no family owns returns the creating prop
unchanged. Per-item mode/owner/group still outrank both at the task layer
(the same precedence the subdir task always used). When no family declares
a prop the merged result equals the input, so prop-less deployments keep
their DIRMODE/OWNER/GROUP behavior exactly.
"""

from __future__ import absolute_import, division, print_function

__metaclass__ = type

import posixpath

from jinja2 import pass_context

try:
    from ansible.plugins.test.core import wrapped_test_undefined as _is_undefined
except ImportError:  # pragma: no cover - standalone fallback
    from jinja2 import Undefined

    def _is_undefined(value):
        return isinstance(value, Undefined)


def _mapping_or_empty(value):
    if value is None or _is_undefined(value) or not isinstance(value, dict):
        return {}
    return value


def _norm_root(value):
    if not isinstance(value, str) or not value:
        return None
    root = posixpath.normpath(value)
    return root if root.startswith("/") else None


def _owner_candidates(scope):
    """(materialized_root, family prop) pairs, most specific family first.

    DIRSET families come first: their roots are the canonical exposure
    trees (an etc-typed deployment's DIR equals its ETC root, and the
    DIRSET family's prop is the deployment-visible policy). The DIR-rooted
    FILES pseudo-family participates last through ROOT_PROP so DIR-owned
    paths (bin/, README, ...) stop leaking an unrelated writer family's
    prop. Longest root wins on overlap; equal roots keep DIRSET order.
    """
    families = _mapping_or_empty(_mapping_or_empty(scope.get("_ARTIFACTS")).get("families"))
    dirset = scope.get("DIRSET")
    if dirset is None or _is_undefined(dirset):
        dirset = []
    candidates = []
    for kind in dirset:
        if not isinstance(kind, str) or not kind:
            continue
        upper = kind.upper()
        root = _norm_root(_mapping_or_empty(families.get(upper + "_FILES")).get("materialized_root"))
        if root:
            candidates.append((root, scope.get(upper + "_PROP")))
    root = _norm_root(_mapping_or_empty(families.get("FILES")).get("materialized_root"))
    if root:
        candidates.append((root, scope.get("ROOT_PROP")))
    return sorted(candidates, key=lambda pair: len(pair[0]), reverse=True)


def resolve_family_prop(scope, prop, path):
    """Pure resolution logic — testable without Ansible context."""
    prop = _mapping_or_empty(prop)
    if not isinstance(path, str) or not path:
        return prop
    target = posixpath.normpath(path)
    for root, owner_prop in _owner_candidates(scope):
        if target == root or target.startswith(root + "/"):
            merged = dict(prop)
            merged.update(_mapping_or_empty(owner_prop))
            return merged
    return prop


class FilterModule(object):
    @pass_context
    def prop_for(self, context, prop, path):
        # context.get_all() returns the full merged scope (play + role + task
        # vars) without touching the deprecated 'vars' dictionary magic.
        # Falls back to context.vars for older Jinja2 without get_all().
        get_all = getattr(context, "get_all", None)
        if callable(get_all):
            scope = get_all() or {}
        else:  # pragma: no cover - older Jinja2
            scope = context.vars or {}
        return resolve_family_prop(scope, prop, path)

    def filters(self):
        return {"prop_for": self.prop_for}
