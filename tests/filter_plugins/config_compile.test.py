#!/usr/bin/env python3

import sys

sys.path.insert(0, "library/filter_plugins")

from ansible.errors import AnsibleFilterError
from config_compile import compile_config, publish_config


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


def fixture():
    return {
        "opencode.json": {
            "processor": "json-deep-merge",
            "inputs": [
                {"file": "base.json"},
                {"glob": "core/*.json", "name": "core"},
                {"glob": "mcp/*.json", "name": "mcp", "remote": True},
            ],
        },
        "zimfw.conf": {
            "processor": "block-in-file",
            "remote": True,
            "block": {"after": "EOF", "remove_match": ["^legacy-zim-"]},
        },
        "policy.conf": {
            "processor": "concat",
            "disabled_suffix": False,
            "validate": 'test -s "$CONFIG_CANDIDATE"',
            "inputs": [{"glob": "policy.d/*.conf"}],
        },
        "bookmarks.json": {
            "processor": "json-deep-merge",
            "inputs": [
                {"file": "bm-base.json"},
                {
                    "glob": "shelf/*.json",
                    "name": "shelf",
                    "remote": True,
                    "initial": "disabled",
                    "place": {"at": "mcp.servers", "as": "object"},
                    "envsubst": {"reference": "{env:%s}"},
                },
            ],
        },
    }


def test_compile():
    plan = compile_config(fixture(), "/srv/app/etc", "/srv/app/bin", ".disabled")
    configs = plan["spec"]["configs"]

    check("config names", list(configs), ["opencode", "zimfw", "policy", "bookmarks"])
    check("filename output", configs["opencode"]["output"], "/srv/app/etc/opencode.json")
    check("file canonicalization", configs["opencode"]["inputs"][0]["file"], "/srv/app/etc/base.json")
    check("glob canonicalization", configs["opencode"]["inputs"][1]["glob"], "/srv/app/etc/core/*.json")
    check("common disabled suffix", configs["opencode"]["inputs"][1]["disabled_suffix"], ".disabled")
    check("initial disabled compiled", configs["bookmarks"]["inputs"][1]["initial"], "disabled")
    check("remote registry initial", plan["spec"]["remotes"]["shelf"]["initial"], "disabled")
    check(
        "remote registry keeps suffix",
        plan["spec"]["remotes"]["shelf"]["disabled_suffix"],
        ".disabled",
    )
    check(
        "envsubst reference compiled",
        configs["bookmarks"]["inputs"][1]["envsubst"],
        {"reference": "{env:%s}"},
    )
    recipe_remote = compile_config({
        "x.json": {"processor": "json-deep-merge", "remote": True, "inputs": [{"glob": "d/*.json", "initial": "disabled"}]}
    }, "/etc")
    check("recipe remote honors initial", recipe_remote["spec"]["configs"]["x"]["inputs"][0]["initial"], "disabled")
    check("inferred glob", configs["zimfw"]["inputs"][0]["glob"], "/srv/app/etc/zimfw.conf.d/*.conf")
    check("derived namespace", configs["zimfw"]["block"]["namespace"], "zimfw")
    check("config remote chooses first glob", configs["zimfw"]["inputs"][0]["remote"], True)
    check("remote registry", plan["spec"]["remotes"]["zimfw.conf.d"]["config"], "zimfw")
    check("disabled suffix false", configs["policy"]["inputs"][0]["disabled_suffix"], None)
    check("candidate validation", configs["policy"]["validate"], 'test -s "$CONFIG_CANDIDATE"')
    check(
        "glob directories contributed",
        {
            "/srv/app/etc/core",
            "/srv/app/etc/mcp",
            "/srv/app/etc/zimfw.conf.d",
            "/srv/app/etc/policy.d",
        }.issubset(set(plan["dirs"])),
        True,
    )

    names = [item["name"] for item in plan["bins"]]
    check("flat leaf exists", "internal/config/opencode" in names, True)
    check("final internal runner emitted directly", "config/run.sh" in names, True)
    check("legacy recipe command absent", "config-opencode.sh" in names, False)
    check("legacy input toggle absent", "disable-mcp.sh" in names, False)
    check("built remote implementation", "config-remote.mjs" in names, True)
    check("single remote implementation", len([name for name in names if name.startswith("config-remote")]), 1)
    check("immutable toggle absent", "disable-policy.d.sh" in names, False)
    leaf = next(item for item in plan["bins"] if item["name"] == "internal/config/opencode")
    check("leaf shares processor", leaf["link"], "config/processors/json-deep-merge")
    check("compiler contributes no legacy statuses", plan["statuses"], [])

    published = publish_config({"other": {"spec": "preserved"}}, plan)
    check("unrelated subsystem preserved", published["other"]["spec"], "preserved")
    check("normalized spec published", published["config"]["spec"], plan["spec"])
    check("spec file contributed", published["config"]["contrib"]["ETC_FILES"][-1]["name"], "config.spec.json")


def test_validation():
    plan = compile_config({"app.json": {"processor": "json-deep-merge", "inputs": [{
        "glob": "portable/*.json", "remote": True,
        "place": {"at": "mcp.servers", "as": "object", "command_args": True, "rename": {"environment": "env"}},
        "envsubst": {"file": "../env.export"},
    }]}}, "/etc")
    check("placement compiled", plan["spec"]["configs"]["app"]["inputs"][0]["place"], {
        "at": "mcp.servers", "as": "object", "command_args": True, "rename": {"environment": "env"},
    })
    injected = compile_config({"app.json": {"processor": "json-deep-merge", "inputs": [{
        "glob": "portable/*.json", "remote": True,
        "place": {"at": "mcp.servers", "as": "object", "set": {"disabled": True}},
    }]}}, "/etc")
    check("placement injection compiled", injected["spec"]["configs"]["app"]["inputs"][0]["place"]["set"], {"disabled": True})
    literal = compile_config({"app.json": {"processor": "json-deep-merge", "inputs": [{
        "glob": "portable/*.json", "remote": True,
        "place": {"at": ["amp.mcpServers"], "as": "object"},
    }]}}, "/etc")
    check("literal segment placement compiled", literal["spec"]["configs"]["app"]["inputs"][0]["place"]["at"], ["amp.mcpServers"])
    check("envsubst compiled", plan["spec"]["configs"]["app"]["inputs"][0]["envsubst"], {"file": "../env.export"})
    for item, message in [
        ({"place": {"at": "mcp..servers", "as": "object"}}, "dotted path"),
        ({"place": {"at": [], "as": "object"}}, "segment list"),
        ({"place": {"at": ["amp.mcpServers", ""], "as": "object"}}, "single-line names"),
        ({"place": {"at": 7, "as": "object"}}, "segment list"),
        ({"place": {"at": "mcp", "as": "something"}}, "must be object or array"),
        ({"place": {"at": "mcp"}}, "requires 'at' and 'as'"),
        ({"place": {"at": "mcp", "as": "object", "command_args": "yes"}}, "must be true or false"),
        ({"place": {"at": "mcp", "as": "object", "rename": {"environment": ""}}}, "non-empty names"),
        ({"place": {"at": "mcp", "as": "object", "split": True}}, "unknown settings"),
        ({"place": {"at": "mcp", "as": "object", "set": {}}}, "field names to values"),
        ({"place": {"at": "mcp", "as": "object", "set": {"a.b": 1}}}, "field names to values"),
        ({"place": {"at": "mcp", "as": "object", "set": {"type": "remote"}}}, "field names to values"),
        ({"envsubst": {"file": ""}}, "non-empty file path"),
        ({"envsubst": {"file": "a", "reference": "{env:%s}"}}, "exactly one of file or reference"),
        ({"envsubst": {"reference": "{env}"}}, "exactly one %s placeholder"),
        ({"envsubst": {"reference": "%s%s"}}, "exactly one %s placeholder"),
        ({"envsubst": {"reference": ""}}, "exactly one %s placeholder"),
        ({"envsubst": {"reference": 7}}, "exactly one %s placeholder"),
    ]:
        check_raises("invalid JSON input transform", lambda item=item: compile_config({
            "app.json": {"processor": "json-deep-merge", "inputs": [{"glob": "d/*.json", **item}]}
        }, "/etc"), message)
    for item, message in [
        ({"glob": "d/*.json", "initial": "disabled"}, "requires a remote input"),
        ({"glob": "d/*.json", "remote": True, "initial": "enabled"}, "must be 'disabled'"),
        (
            {"glob": "d/*.json", "remote": True, "initial": "disabled", "disabled_suffix": False},
            "requires a disabled suffix",
        ),
        ({"file": "x.json", "initial": "disabled"}, "unknown settings"),
    ]:
        check_raises("invalid initial setting", lambda item=item: compile_config({
            "x.json": {"processor": "json-deep-merge", "inputs": [item]}
        }, "/etc"), message)
    check_raises("non-JSON placement", lambda: compile_config({
        "app.conf": {"processor": "concat", "inputs": [{"glob": "d/*.conf", "place": {"at": "x", "as": "object"}}]}
    }, "/etc"), "require the json-deep-merge processor")
    check_raises("file placement needs slot", lambda: compile_config({
        "app.json": {"processor": "json-deep-merge", "inputs": [{"file": "x.json", "place": {"at": "mcp", "as": "object"}}]}
    }, "/etc"), "requires a glob input")
    check_raises(
        "removed artifact input",
        lambda: compile_config({"x.conf": {"processor": "concat", "inputs": [{"artifact": "y"}]}}, "/etc"),
        "exactly one file or glob",
    )
    check_raises(
        "removed anchor setting",
        lambda: compile_config({"x.conf": {"processor": "block-in-file", "block": {"anchor": "eof:100"}}}, "/etc"),
        "unknown settings: anchor",
    )
    check_raises(
        "placement conflict",
        lambda: compile_config({"x.conf": {"processor": "block-in-file", "block": {"before": "BOF", "after": "EOF"}}}, "/etc"),
        "conflicting placement",
    )
    check_raises(
        "duplicate derived name",
        lambda: compile_config({"a/x.conf": {"processor": "concat"}, "b/x.conf": {"processor": "concat"}}, "/etc"),
        "duplicate config name",
    )


def test_external_processor():
    processor = {"command": "config/keybinding processor", "args": ["--target", "niri", "a'b", "$(false)", ""]}
    plan = compile_config({"launch.kdl": {"processor": processor, "inputs": []}}, "/etc")
    check("external processor spec", plan["spec"]["configs"]["launch"]["processor"], processor)
    leaf = next(item for item in plan["bins"] if item["name"] == "internal/config/launch")
    check("external leaf quoting", leaf["content"], 'exec "$DIR/bin/"\'config/keybinding processor\' --target niri \'a\'"\'"\'b\' \'$(false)\' \'\' "$@"')
    check("external leaf environment", leaf["helpers"], ["env"])
    absolute = compile_config({"x": {"processor": {"command": "/opt/processor"}, "inputs": []}}, "/etc")
    check("absolute command", absolute["bins"][-1]["content"], 'exec /opt/processor "$@"')
    for bad, message in [
        ({"command": ""}, "executable path"),
        ({"command": "../processor"}, "without traversal"),
        ({"command": "a//b"}, "without traversal"),
        ({"command": "a\n"}, "control characters"),
        ({"command": "a", "args": "--flag"}, "sequence"),
        ({"command": "a", "args": [1]}, "strings"),
        ({"command": "a", "args": ["\0"]}, "control characters"),
        ({"command": "a", "shell": True}, "unknown settings"),
        ("unknown", "unsupported processor"),
    ]:
        check_raises("bad external processor", lambda bad=bad: compile_config({"x": {"processor": bad}}, "/etc"), message)


def test_commit_and_block_seams():
    plan = compile_config({"root.kdl": {"processor": "block-in-file", "block": {"comment": "//", "before": "^// anchor$"}, "inputs": [
        {"file": "one.kdl", "block": {"id": "first"}}, {"file": "two.kdl", "block": {"id": "second"}},
    ]}, "linked.kdl": {"processor": "concat", "link": "/source/body.kdl"}}, "/etc", transaction_validate='validate-closure "$CONFIG_CANDIDATES_FILE"')
    check("transaction hook", plan["spec"]["transaction_validate"], 'validate-closure "$CONFIG_CANDIDATES_FILE"')
    check("link declaration", plan["spec"]["configs"]["linked"]["link"], "/source/body.kdl")
    check("stable block id", plan["spec"]["configs"]["root"]["inputs"][0]["block"]["id"], "first")
    check("inherited comment", plan["spec"]["configs"]["root"]["inputs"][0]["block"]["comment"], "//")
    for configs, message in [
        ({"x": {"processor": "concat", "link": "relative"}}, "absolute symlink"),
        ({"x": {"processor": "block-in-file", "inputs": [{"glob": "d/*", "block": {"id": "x"}}]}}, "explicit file"),
        ({"x": {"processor": "block-in-file", "inputs": [{"file": "a", "block": {"id": "x"}}, {"file": "b", "block": {"id": "x"}}]}}, "duplicate block.id"),
        ({"x": {"processor": "block-in-file", "inputs": [{"file": "a", "block": {"comment": "//"}}]}}, "consistently"),
    ]:
        check_raises("invalid commit/block settings", lambda configs=configs: compile_config(configs, "/etc"), message)


def test_ini_upsert():
    plan = compile_config({"filelightrc": {
        "dir": "/home/user/.config",
        "processor": "ini-upsert",
        "ini": {"group": "filelight_part", "key": "skipList", "separator": ",", "flags": "[$e]"},
        "inputs": [{"glob": "filelightrc.d/skipList/*.conf", "dir": "/etc/opt/filelight/etc"}],
    }}, "/etc/opt/filelight/etc", "/etc/opt/filelight/bin")
    recipe = plan["spec"]["configs"]["filelightrc"]
    check("ini settings compiled", recipe["ini"], {
        "group": "filelight_part", "targets": {"skipList": {"separator": ",", "flags": "[$e]"}},
    })
    check("ini output honors dir", recipe["output"], "/home/user/.config/filelightrc")
    names = [item["name"] for item in plan["bins"]]
    check("ini reducer deployed", "config/ini.ts" in names, True)
    check("env reducer withheld", "config/env.py" in names, False)
    check("ini trampoline emitted", "config/processors/ini-upsert" in names, True)
    leaf = next(item for item in plan["bins"] if item["name"] == "internal/config/filelightrc")
    check("ini leaf link", leaf["link"], "config/processors/ini-upsert")
    check("ini drop-in directory contributed", "/etc/opt/filelight/etc/filelightrc.d/skipList" in plan["dirs"], True)

    value_plan = compile_config({"x.conf": {"processor": "ini-upsert", "ini": {"group": "g", "key": "k"}}}, "/etc")
    check("value mode without separator", value_plan["spec"]["configs"]["x"]["ini"], {"group": "g", "targets": {"k": {}}})

    multi = compile_config({"app.conf": {
        "processor": "ini-upsert",
        "ini": {"group": "g", "targets": {"skipList": {"separator": ",", "flags": "[$e]"}, "scanAcrossMounts": {}}},
        "inputs": [{"glob": "app.d/skipList/*.conf"}, {"glob": "app.d/scanAcrossMounts/*.conf"}],
    }}, "/etc")
    check("multi targets compiled", multi["spec"]["configs"]["app"]["ini"]["targets"], {
        "skipList": {"separator": ",", "flags": "[$e]"}, "scanAcrossMounts": {},
    })

    for bad, message in [
        ({}, "key is required"),
        ({"key": "a=b"}, "must not contain"),
        ({"key": " skipList"}, "surrounding whitespace"),
        ({"key": "k", "group": "[g]"}, "bracket interior"),
        ({"key": "k", "separator": ""}, "non-empty"),
        ({"key": "k", "flags": "$e"}, "bracketed key suffix"),
        ({"key": "k", "extra": True}, "unknown settings"),
        ({"key": "k", "targets": {"k": {}}}, "cannot combine"),
        ({"targets": {}}, "cannot be empty"),
        ({"targets": {"a=b": {}}}, "must not contain"),
        ({"targets": {"a": {"sep": 1}}}, "unknown setting"),
    ]:
        check_raises("invalid ini settings", lambda bad=bad: compile_config({
            "x.conf": {"processor": "ini-upsert", "ini": bad}
        }, "/etc"), message)
    check_raises("ini requires its processor", lambda: compile_config({
        "x.conf": {"processor": "concat", "ini": {"key": "k"}}
    }, "/etc"), "require the ini-upsert processor")
    check_raises(
        "routed input names a target",
        lambda: compile_config({"x.conf": {
            "processor": "ini-upsert",
            "ini": {"targets": {"a": {}, "b": {}}},
            "inputs": [{"glob": "x.d/c/*.conf"}],
        }}, "/etc"), "does not name a declared target",
    )
    check_raises(
        "routed input requires globs",
        lambda: compile_config({"x.conf": {
            "processor": "ini-upsert",
            "ini": {"targets": {"a": {}, "b": {}}},
            "inputs": [{"file": "one"}],
        }}, "/etc"), "requires per-key glob inputs",
    )


if __name__ == "__main__":
    test_compile()
    test_validation()
    test_external_processor()
    test_commit_and_block_seams()
    test_ini_upsert()
