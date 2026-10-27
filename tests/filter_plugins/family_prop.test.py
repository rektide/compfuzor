#!/usr/bin/env python3
import sys

sys.path.insert(0, "library/filter_plugins")

from family_prop import resolve_family_prop


def check(label, actual, expected):
    if actual != expected:
        raise AssertionError(f"{label}: expected {expected!r}, got {actual!r}")
    print(f"ok: {label}")


def artifacts(etc="/etc/opt/x-main", srv="/srv/x-main", files_root="/srv/x-main"):
    families = {}
    if etc:
        families["ETC_FILES"] = {"materialized_root": etc}
    if srv:
        families["SRV_FILES"] = {"materialized_root": srv}
    if files_root:
        families["FILES"] = {"materialized_root": files_root}
    return {"families": families}


def scope(etc_prop=None, srv_prop=None, root_prop=None, **artifacts_kwargs):
    result = {"_ARTIFACTS": artifacts(**artifacts_kwargs), "DIRSET": ["opt", "srv", "etc"]}
    if etc_prop is not None:
        result["ETC_PROP"] = etc_prop
    if srv_prop is not None:
        result["SRV_PROP"] = srv_prop
    if root_prop is not None:
        result["ROOT_PROP"] = root_prop
    return result


# The owning family's prop wins over the creating family's prop.
check(
    "owner family governs its root",
    resolve_family_prop(scope(etc_prop={"mode": "0755"}), {"mode": "0770"}, "/etc/opt/x-main"),
    {"mode": "0755"},
)
check(
    "owner family governs paths under its root",
    resolve_family_prop(scope(etc_prop={"mode": "0755"}), {}, "/etc/opt/x-main/kanata/basemap.d"),
    {"mode": "0755"},
)

# Merge semantics: owner keys fall through to the creating family's keys.
check(
    "owner keys fall through per key",
    resolve_family_prop(scope(etc_prop={"owner": "_kanata"}), {"mode": "0770", "group": "rektide"}, "/etc/opt/x-main"),
    {"mode": "0770", "group": "rektide", "owner": "_kanata"},
)

# No owner declaration: the creating prop passes through unchanged.
check(
    "prop-less owner keeps creating prop",
    resolve_family_prop(scope(), {"mode": "0770"}, "/etc/opt/x-main"),
    {"mode": "0770"},
)

# A path no family owns (DIR-owned or foreign): unchanged.
check(
    "unowned path keeps creating prop",
    resolve_family_prop(scope(etc_prop={"mode": "0755"}), {"mode": "0770"}, "/srv/x-main/bin/config/processors"),
    {"mode": "0770"},
)

# Longest root wins: an ETC-rooted path nested under a shorter root resolves
# to the ETC family, not the SRV family that also prefixes it.
check(
    "longest materialized root wins",
    resolve_family_prop(
        {"_ARTIFACTS": artifacts(etc="/srv/x-main/etc", srv="/srv/x-main"), "DIRSET": ["srv", "etc"], "ETC_PROP": {"mode": "0755"}},
        {},
        "/srv/x-main/etc/kanata/basemap.d",
    ),
    {"mode": "0755"},
)

# The DIR-rooted FILES pseudo-family participates through ROOT_PROP, after
# DIRSET families: a DIR-owned path stops leaking an unrelated writer's prop.
# (When DIR equals a DIRSET family root -- srv-typed deployments -- that
# family's prop legitimately outranks ROOT_PROP; equal-root precedence is
# pinned below.)
check(
    "FILES pseudo-family resolves via ROOT_PROP",
    resolve_family_prop(scope(root_prop={"mode": "0750"}, srv=None), {"mode": "0770"}, "/srv/x-main/bin/config"),
    {"mode": "0750"},
)
check(
    "DIRSET family outranks FILES at an equal root",
    resolve_family_prop(scope(srv_prop={"mode": "0755"}, root_prop={"mode": "0750"}), {}, "/srv/x-main"),
    {"mode": "0755"},
)

# Degenerate scopes (no _ARTIFACTS, no DIRSET, odd values) never explode.
check(
    "missing artifacts scope keeps prop",
    resolve_family_prop({}, {"mode": "0770"}, "/etc/opt/x-main"),
    {"mode": "0770"},
)
check(
    "non-mapping prop coerces empty",
    resolve_family_prop(scope(etc_prop="0755"), {"mode": "0770"}, "/etc/opt/x-main"),
    {"mode": "0770"},
)
check(
    "empty path keeps prop",
    resolve_family_prop(scope(etc_prop={"mode": "0755"}), {"mode": "0770"}, ""),
    {"mode": "0770"},
)

print("family_prop: all checks passed")
