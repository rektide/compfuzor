#!/usr/bin/env python3

import re
import sys

sys.path.insert(0, "library/filter_plugins")

from ansible.errors import AnsibleFilterError
from config_compile import compile_config
from config_context_compile import compile_config_contexts


def check(label, actual, expected):
    if actual != expected:
        raise AssertionError(f"{label}: expected {expected!r}, got {actual!r}")
    print(f"ok: {label}")


def check_raises(label, callback, expected):
    try:
        callback()
    except AnsibleFilterError as error:
        if expected not in str(error):
            raise AssertionError(f"{label}: unexpected error: {error}") from error
    else:
        raise AssertionError(f"{label}: did not raise")
    print(f"ok: {label}")


def base_plan():
    return compile_config(
        {
            "outputs/app.conf": {
                "processor": "concat",
                "inputs": [
                    {"file": "inputs/base.conf"},
                    {"glob": "inputs/app.d/*.conf", "name": "fragments"},
                ],
            },
            "outputs/settings.json": {
                "processor": "json-deep-merge",
                "inputs": [{"glob": "inputs/settings.d/*.json"}],
            },
        },
        "/opt/example/etc",
        "/opt/example/bin",
    )


def test_compile_contexts():
    original = base_plan()
    compiled = compile_config_contexts(
        original,
        {
            "user": {
                "scope": "user",
                "root": "config",
                "subpath": "example",
                "install": "assemble",
                "dropins": "link",
                "configs": {
                    "app": {
                        "output": {"env": "APP_CONFIG", "default": "outputs/app.conf", "ignore": ["/opt/example/etc/outputs/app.conf"]},
                        "inputs": {"fragments": "local/app.d"},
                    }
                },
            },
            "system-test": {
                "scope": "system",
                "root": "/scratch/system config",
            },
        },
        "/opt/example/etc",
        "/opt/example/bin",
    )

    check("base plan is pure", "contexts" in original["spec"], False)
    user = compiled["spec"]["contexts"]["user"]
    check("user class root", user["root"], {"path": "${XDG_CONFIG_HOME}"})
    check("context subpath", user["subpath"], "example")
    check("context install default", user["install"], "assemble")
    check("context drop-in default", user["dropins"], "link")
    check("config spec version", compiled["spec"]["version"], 2)
    check("config default context", compiled["spec"]["defaultContext"], "user")
    check("positive install owner", compiled["spec"]["installOwner"], "config")
    check("canonical context is explicit", compiled["spec"]["contexts"]["canonical"]["canonical"], True)
    check("context selection", list(user["configs"]), ["app"])
    check(
        "output environment selector",
        user["configs"]["app"]["output"],
        {"env": "APP_CONFIG", "default": {"relative": "outputs/app.conf"}, "ignore": ["/opt/example/etc/outputs/app.conf"]},
    )
    check("ETC file keeps relative path", user["configs"]["app"]["inputs"][0], {"relative": "inputs/base.conf"})
    check("named input override", user["configs"]["app"]["inputs"][1], {"relative": "local/app.d"})
    system = compiled["spec"]["contexts"]["system-test"]
    check("exact root", system["root"], {"path": "/scratch/system config"})
    check("omitted configs selects all", list(system["configs"]), ["app", "settings"])
    check("derived output", system["configs"]["settings"]["output"], {"relative": "outputs/settings.json"})

    bins = {item["name"]: item for item in compiled["bins"]}
    check("built omnibus runtime", bins["compfuzor-runtime.mjs"]["raw"], True)
    check("omnibus runtime source", bins["compfuzor-runtime.mjs"]["src"].endswith("/runtime/compfuzor-runtime.mjs"), True)
    check("command runtime alias", bins["config/command.mjs"]["link"], "compfuzor-runtime.mjs")
    check("no deployed TypeScript runtime", [name for name in bins if name.endswith(".ts")], [])
    check("context module directory", "/opt/example/bin/config" in compiled["dirs"], True)
    check("internal runner bypass-neutral", bins["config/run.sh"]["bypass"], False)
    check("internal processor bypass-neutral", bins["config/processor.sh"]["bypass"], False)
    check("processor leaves bypass-neutral", bins["config/processors/concat"]["bypass"], False)
    fixed = {f"config-{action}.sh" for action in ("install", "assemble", "sync-inputs", "publish", "inputs", "status")}
    check("fixed action symlinks exactly once", fixed.issubset(bins), True)
    check("fixed actions link to dispatcher", {bins[name]["link"] for name in fixed}, {"config/command.mjs"})
    check("ordinary install uses explicit action metadata", bins["config-install.sh"]["action"], "install")
    check("ordinary install is unscoped", "scope" in bins["config-install.sh"], False)
    check("non-install actions do not compose", all(bins[name].get("compose") is False for name in fixed - {"config-install.sh"}), True)
    check(
        "status lane reporter is registered",
        compiled["statuses"],
        [{"name": "status-config.sh", "exit2": "error"}],
    )
    check("status lane reporter wraps the fixed status command", bins["status-config.sh"]["content"], 'exec "$DIR/bin/config-status.sh" "$@"')
    check("status lane reporter never composes", bins["status-config.sh"]["compose"], False)
    check("status lane reporter is not a link alias", "link" in bins["status-config.sh"], False)
    forbidden = re.compile(r"^(?:config-(?:user|system-test)|install-config-|status-config-context-)")
    check("no context or strategy wrappers", [name for name in bins if forbidden.match(name)], [])


def test_validation():
    check_raises(
        "scope required",
        lambda: compile_config_contexts(base_plan(), {"user": {"root": "config"}}, "/opt/example/etc", "/opt/example/bin"),
        "scope must be user or system",
    )
    check_raises(
        "contexts require recipes",
        lambda: compile_config_contexts({"spec": {"configs": {}}, "bins": []}, {"user": {"scope": "user", "root": "config"}}, "/opt/example/etc", "/opt/example/bin"),
        "requires at least one",
    )
    check_raises(
        "root required",
        lambda: compile_config_contexts(base_plan(), {"user": {"scope": "user"}}, "/opt/example/etc", "/opt/example/bin"),
        "root is required",
    )
    check_raises(
        "unknown config",
        lambda: compile_config_contexts(
            base_plan(), {"user": {"scope": "user", "root": "config", "configs": ["missing"]}}, "/opt/example/etc", "/opt/example/bin"
        ),
        "unknown config",
    )
    check_raises(
        "relative root rejected",
        lambda: compile_config_contexts(
            base_plan(), {"user": {"scope": "user", "root": "relative"}}, "/opt/example/etc", "/opt/example/bin"
        ),
        "must be absolute",
    )
    check_raises(
        "unknown runtime root rejected",
        lambda: compile_config_contexts(
            base_plan(), {"user": {"scope": "user", "root": "${OTHER}/path"}}, "/opt/example/etc", "/opt/example/bin"
        ),
        "unsupported runtime expression",
    )
    check_raises(
        "invalid install default",
        lambda: compile_config_contexts(
            base_plan(), {"user": {"scope": "user", "root": "config", "install": "replace"}}, "/opt/example/etc", "/opt/example/bin"
        ),
        "install must be assemble, copy, or link",
    )

    external = compile_config(
        {"app.conf": {"processor": "concat", "inputs": [{"file": "/outside/base.conf"}]}},
        "/opt/example/etc",
        "/opt/example/bin",
    )
    check_raises(
        "external input requires binding",
        lambda: compile_config_contexts(external, {"user": {"scope": "user", "root": "config"}}, "/opt/example/etc", "/opt/example/bin"),
        "outside ETC",
    )
    rebound = compile_config_contexts(
        external,
        {"user": {"scope": "user", "root": "config", "configs": {"app": {"inputs": {0: "inputs/base.conf"}}}}},
        "/opt/example/etc",
        "/opt/example/bin",
    )
    check("external input explicit binding", rebound["spec"]["contexts"]["user"]["configs"]["app"]["inputs"][0], {"relative": "inputs/base.conf"})

    colliding = base_plan()
    colliding["bins"].append({"name": "config-assemble.sh"})
    check_raises(
        "generated command collision",
        lambda: compile_config_contexts(colliding, {"user": {"scope": "user", "root": "config"}}, "/opt/example/etc", "/opt/example/bin"),
        "generated command collision",
    )

    check_raises(
        "default context must be declared",
        lambda: compile_config_contexts(base_plan(), {"host": {"scope": "system", "root": "/srv/host"}}, "/opt/example/etc", "/opt/example/bin", "user"),
        "CONFIG_CONTEXT must name",
    )

    canonical_only = compile_config_contexts(base_plan(), {}, "/opt/example/etc", "/opt/example/bin", "user")
    check("context-free configs default canonical", canonical_only["spec"]["defaultContext"], "canonical")
    check("canonical-only install does not compose", {item["name"]: item for item in canonical_only["bins"]}["config-install.sh"]["compose"], False)

    owned = compile_config_contexts(
        base_plan(), {"user": {"scope": "user", "root": "config"}},
        "/opt/example/etc", "/opt/example/bin", "user", "zim",
    )
    check("other domain ownership suppresses config composition", {item["name"]: item for item in owned["bins"]}["config-install.sh"]["compose"], False)

    identified = compile_config_contexts(
        base_plan(), {"user": {"scope": "user", "root": "config"}},
        "/opt/example/etc", "/opt/example/bin", "user", identity="kanata",
    )
    identified_bins = {item["name"]: item for item in identified["bins"]}
    check("identified status command stays fixed-surface", identified_bins["config-kanata-status.sh"]["link"], "config/command.mjs")
    check(
        "identified status lane reporter wraps the identified command",
        identified_bins["status-config-kanata.sh"]["content"],
        'exec "$DIR/bin/config-kanata-status.sh" "$@"',
    )
    check(
        "identified status lane reporter is registered",
        identified["statuses"],
        [{"name": "status-config-kanata.sh", "exit2": "error"}],
    )


if __name__ == "__main__":
    plain = compile_config_contexts(base_plan(), {}, "/opt/example/etc", "/opt/example/bin")
    check("whole-file recipes have no automatic uninstall", any(b["name"].startswith("uninstall") for b in plain["bins"]), False)
    plain_leaves = {b["name"]: b for b in plain["bins"] if b.get("action") in ("install", "uninstall")}
    check(
        "canonical-only whole-file recipes still compose install",
        list(plain_leaves),
        ["install-config.sh"],
    )
    check(
        "install leaf pins applied recipes",
        plain_leaves["install-config.sh"]["content"],
        'exec "$DIR/bin/config-assemble.sh" --context canonical app settings',
    )
    check("install leaf is deployment rooted", plain_leaves["install-config.sh"]["deployment_rooted"], True)
    contextual = compile_config_contexts(base_plan(), {"user": {"scope": "user", "root": "config"}}, "/opt/example/etc", "/opt/example/bin")
    check(
        "context deployments keep the typed install lane",
        [b["name"] for b in contextual["bins"] if b.get("action") in ("install", "uninstall")],
        ["config-install.sh"],
    )
    blocks = compile_config({
        "shell.conf": {"processor": "block-in-file"},
        "manual.conf": {"processor": "block-in-file", "apply": False},
        "whole.conf": {"processor": "concat"},
    }, "/opt/example/etc", "/opt/example/bin")
    for identity in (None, "shells"):
        compiled = compile_config_contexts(blocks, {}, "/opt/example/etc", "/opt/example/bin", identity=identity)
        suffix = "-shells" if identity else ""
        command = "config-shells-assemble.sh" if identity else "config-assemble.sh"
        leaves = {b["name"]: b for b in compiled["bins"] if b.get("action") in ("install", "uninstall")}
        check(
            "block recipes compose install and uninstall leaves",
            sorted(leaves),
            sorted(("uninstall-config" + suffix + ".sh", "install-config" + suffix + ".sh")),
        )
        check(
            "uninstall selects only applied block recipes",
            leaves["uninstall-config" + suffix + ".sh"]["content"],
            'exec "$DIR/bin/' + command + '" --retire --context canonical shell',
        )
        check(
            "install selects all applied recipes",
            leaves["install-config" + suffix + ".sh"]["content"],
            'exec "$DIR/bin/' + command + '" --context canonical shell whole',
        )
        check("uninstall is deployment rooted", leaves["uninstall-config" + suffix + ".sh"]["deployment_rooted"], True)
    test_compile_contexts()
    test_validation()
