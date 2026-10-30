#!/usr/bin/env python3

import sys

sys.path.insert(0, "library/filter_plugins")

from bin_composers import bin_composers, partition_bin_states  # noqa: E402


def check(label, actual, expected):
    if actual != expected:
        raise AssertionError(f"{label}: expected {expected!r}, got {actual!r}")
    print(f"ok: {label}")


def check_raises(label, operation, expected):
    try:
        operation()
    except Exception as error:
        if expected not in str(error):
            raise AssertionError(
                f"{label}: expected error containing {expected!r}, got {error!r}"
            ) from error
        print(f"ok: {label}")
        return
    raise AssertionError(f"{label}: expected an exception")


def test_composes_unscoped_actions():
    result = bin_composers(
        [
            {"name": "build.sh"},
            {"name": "build-app.sh"},
            {"name": "install-app.sh"},
        ]
    )
    check(
        "composes unscoped actions",
        result,
        [
            {
                "name": "build.sh",
                "action": "build",
                "generated_by": "gen_bins",
                "run_all": ["build-app.sh"],
                "base_helpers": ["env", "setopts", "loud"],
            },
            {
                "name": "install.sh",
                "action": "install",
                "generated_by": "gen_bins",
                "run_all": ["install-app.sh"],
                "base_helpers": ["env", "setopts", "loud"],
            },
        ],
    )


def test_composes_explicit_and_filename_user_scopes():
    result = bin_composers(
        [
            {"name": "install-user.sh"},
            {"name": "install-shell.sh", "scope": ["user", "shell"]},
            {"name": "install-shell-extra.sh", "scope": "shell"},
            {"name": "install-bash-user.sh"},
            {"name": "install-user-zimfw.sh"},
        ]
    )
    check(
        "arrayifies and contains scopes",
        result,
        [
            {
                "name": "install-user.sh",
                "action": "install",
                "generated_by": "gen_bins",
                "run_all": [
                    "install-shell.sh",
                    "install-bash-user.sh",
                    "install-user-zimfw.sh",
                ],
                "scope": ["user"],
                "base_helpers": ["env", "setopts", "loud"],
            },
            {
                "name": "install-shell.sh",
                "action": "install",
                "generated_by": "gen_bins",
                "run_all": ["install-shell-extra.sh"],
                "scope": ["shell"],
                "base_helpers": ["env", "setopts", "loud"],
            },
        ],
    )


def test_excludes_generated_compositors():
    result = bin_composers(
        [
            {"name": "build.sh"},
            {"name": "build-all.sh", "generated_by": "gen_bins"},
        ]
    )
    check(
        "excludes generated compositors",
        result,
        [],
    )


def test_absent_bins_are_partitioned_and_not_composed():
    bins = [
        {"name": "build-nodejs.sh", "state": "absent"},
        {"name": "install-live.sh"},
    ]
    check(
        "partitions absent tombstones",
        partition_bin_states(bins),
        {
            "present": [{"name": "install-live.sh"}],
            "absent": [{"name": "build-nodejs.sh", "state": "absent"}],
        },
    )
    check(
        "absent build leaf creates no compositor",
        [item["name"] for item in bin_composers(bins)],
        ["install.sh"],
    )


def test_explicit_scope_classifies_systemd_install():
    # Mirrors what vars_systemd_unit.tasks emits: install-service-user.sh with
    # an explicit user scope (filename alone would not match install-user/.user).
    # Note: subsystem-generated bins carry `generated` content but NO
    # `generated_by: gen_bins` marker (that marks gen_bins' own compositor output).
    result = bin_composers(
        [
            {"name": "install-user.sh"},
            {
                "name": "install-service-user.sh",
                "scope": ["user"],
                "generated": 'echo hi',
            },
        ]
    )
    user = [c for c in result if c["name"] == "install-user.sh"]
    check("emits install-user compositor", len(user), 1)
    check(
        "systemd user-scope install joins user compositor",
        user[0]["run_all"],
        ["install-service-user.sh"],
    )
    check("user compositor carries scope", user[0].get("scope"), ["user"])


def test_compose_false_excludes_library_scripts():
    # install-unit.sh is a library sourced by per-type scripts, not an action.
    result = bin_composers(
        [
            {"name": "install-user.sh"},
            {
                "name": "install-unit.sh",
                "src": "../systemd/install-unit.sh",
                "compose": False,
            },
        ]
    )
    names = [c["name"] for c in result]
    check("no unscoped install compositor", "install.sh" not in names, True)
    check(
        "install-unit.sh excluded from user compositor",
        "install-user.sh" not in names,
        True,
    )


def test_composes_apply_actions():
    result = bin_composers(
        [
            {"name": "apply-cache.sh"},
            {"name": "apply-network.sh"},
            {"name": "apply-storage.sh"},
        ]
    )
    check(
        "composes apply actions",
        result,
        [
            {
                "name": "apply.sh",
                "action": "apply",
                "generated_by": "gen_bins",
                "run_all": ["apply-cache.sh", "apply-network.sh", "apply-storage.sh"],
                "base_helpers": ["env", "setopts", "loud"],
            },
        ],
    )


def test_build_install_apply_coexist():
    result = bin_composers(
        [
            {"name": "build-project.sh"},
            {"name": "install-project.sh"},
            {"name": "apply-project.sh"},
            {"name": "apply-patches.sh"},
        ]
    )
    names = [c["name"] for c in result]
    check("three action compositors", names, ["build.sh", "install.sh", "apply.sh"])
    apply_c = [c for c in result if c["name"] == "apply.sh"][0]
    check(
        "apply compositor aggregates all apply scripts",
        apply_c["run_all"],
        ["apply-project.sh", "apply-patches.sh"],
    )


def test_apply_mixed_ungrouped_and_subsystem_leaves():
    # kernel-usb-autosuspend's shape: a playbook-authored apply-devices.sh
    # (ungrouped) plus gen_kernel's subsystem-tagged apply leaves. The scope
    # compositor must nest both: apply-devices.sh directly, the kernel pair
    # rolled up under apply-kernel.sh. BINS order within the main lane
    # decides, and subsystem leaves merge in after playbook BINS.
    result = bin_composers(
        [
            {"name": "apply-devices.sh"},
            {"name": "apply-kernel-modprobe.sh", "subsystem": "kernel"},
            {"name": "apply-kernel-sysfs.sh", "subsystem": "kernel"},
        ]
    )
    by_name = {c["name"]: c for c in result}
    check(
        "emits apply scope + kernel subsystem compositors",
        sorted(by_name),
        ["apply-kernel.sh", "apply.sh"],
    )
    check(
        "kernel subsystem compositor holds the tagged pair",
        by_name["apply-kernel.sh"]["run_all"],
        ["apply-kernel-modprobe.sh", "apply-kernel-sysfs.sh"],
    )
    check(
        "apply scope compositor nests ungrouped leaf + subsystem compositor",
        by_name["apply.sh"]["run_all"],
        ["apply-devices.sh", "apply-kernel.sh"],
    )


def test_subsystem_groups_into_subcompositor():
    # Two systemd installers (user scope) + an ungrouped config installer:
    # the systemd pair rolls up under install-systemd-user.sh, which the
    # install-user.sh scope compositor invokes; the config bin stays direct.
    result = bin_composers(
        [
            {"name": "install-socket-daemon-user.sh", "scope": ["user"], "subsystem": "systemd"},
            {"name": "install-service-daemon-user.sh", "scope": ["user"], "subsystem": "systemd"},
            {"name": "install-app-config.sh", "scope": ["user"]},
        ]
    )
    by_name = {c["name"]: c for c in result}
    check(
        "emits systemd subsystem compositor",
        sorted(by_name),
        ["install-systemd-user.sh", "install-user.sh"],
    )
    check(
        "subsystem compositor holds the systemd pair",
        by_name["install-systemd-user.sh"]["run_all"],
        ["install-socket-daemon-user.sh", "install-service-daemon-user.sh"],
    )
    check(
        "subsystem compositor carries user scope",
        by_name["install-systemd-user.sh"]["scope"],
        ["user"],
    )
    check(
        "scope compositor nests subsystem compositor + ungrouped leaf",
        by_name["install-user.sh"]["run_all"],
        ["install-systemd-user.sh", "install-app-config.sh"],
    )


def test_kernel_leaf_names_create_pure_subsystem_compositors():
    leaves = [
        {"name": "build-kernel-modprobe.sh", "subsystem": "kernel"},
        {"name": "install-kernel-modprobe.sh", "subsystem": "kernel"},
        {"name": "apply-kernel-modprobe.sh", "subsystem": "kernel"},
        {
            "name": "install-kernel-cmdline.sh",
            "subsystem": "kernel",
            "compose": False,
        },
        {"name": "build-kernel-sysctl.sh", "subsystem": "kernel"},
        {"name": "install-kernel-sysctl.sh", "subsystem": "kernel"},
        {"name": "apply-kernel-sysctl.sh", "subsystem": "kernel"},
        {"name": "build-kernel-sysfs.sh", "subsystem": "kernel"},
        {"name": "install-kernel-sysfs.sh", "subsystem": "kernel"},
        {"name": "apply-kernel-sysfs.sh", "subsystem": "kernel"},
        {"name": "install-kernel-params.sh", "subsystem": "kernel"},
        {"name": "install-kernel-bls.sh", "subsystem": "kernel"},
    ]

    result = bin_composers(leaves)
    by_name = {compositor["name"]: compositor for compositor in result}
    check(
        "kernel hierarchy emits pure subsystem and scope compositors",
        list(by_name),
        [
            "build-kernel.sh",
            "install-kernel.sh",
            "apply-kernel.sh",
            "build.sh",
            "install.sh",
            "apply.sh",
        ],
    )
    check(
        "kernel build compositor owns qualified leaves",
        by_name["build-kernel.sh"]["run_all"],
        [
            "build-kernel-modprobe.sh",
            "build-kernel-sysctl.sh",
            "build-kernel-sysfs.sh",
        ],
    )
    check(
        "kernel install compositor owns qualified leaves in contribution order",
        by_name["install-kernel.sh"]["run_all"],
        [
            "install-kernel-modprobe.sh",
            "install-kernel-sysctl.sh",
            "install-kernel-sysfs.sh",
            "install-kernel-params.sh",
            "install-kernel-bls.sh",
        ],
    )
    check(
        "kernel apply compositor owns qualified leaves",
        by_name["apply-kernel.sh"]["run_all"],
        [
            "apply-kernel-modprobe.sh",
            "apply-kernel-sysctl.sh",
            "apply-kernel-sysfs.sh",
        ],
    )
    check(
        "scope compositors call only kernel compositors",
        [
            by_name["build.sh"]["run_all"],
            by_name["install.sh"]["run_all"],
            by_name["apply.sh"]["run_all"],
        ],
        [["build-kernel.sh"], ["install-kernel.sh"], ["apply-kernel.sh"]],
    )
    check(
        "reserved compositor names are not authored leaves",
        any(leaf["name"] in by_name for leaf in leaves),
        False,
    )


def test_subsystem_single_leaf_keeps_compositor():
    result = bin_composers(
        [
            {"name": "install-rust-toolchain.sh", "subsystem": "rust"},
            {"name": "install-extra.sh"},
        ]
    )
    by_name = {compositor["name"]: compositor for compositor in result}
    check(
        "single-leaf subsystem keeps compositor",
        by_name["install-rust.sh"]["run_all"],
        ["install-rust-toolchain.sh"],
    )
    check(
        "scope references single-leaf subsystem compositor",
        by_name["install.sh"]["run_all"],
        ["install-rust.sh", "install-extra.sh"],
    )


def test_rejects_reserved_subsystem_compositor_name():
    check_raises(
        "rejects reserved subsystem compositor name",
        lambda: bin_composers(
            [{"name": "build-kernel.sh", "subsystem": "kernel"}]
        ),
        "reserved subsystem compositor name",
    )
    check_raises(
        "rejects untagged reserved compositor collision",
        lambda: bin_composers(
            [
                {"name": "build-kernel.sh"},
                {"name": "build-kernel-sysctl.sh", "subsystem": "kernel"},
            ]
        ),
        "reserved subsystem compositor name",
    )
    check_raises(
        "rejects non-composing reserved compositor collision",
        lambda: bin_composers(
            [
                {"name": "build-kernel.sh", "compose": False},
                {"name": "build-kernel-sysctl.sh", "subsystem": "kernel"},
            ]
        ),
        "reserved subsystem compositor name",
    )
    check_raises(
        "rejects reserved compositor collision across scopes",
        lambda: bin_composers(
            [
                {"name": "install-systemd-user.sh", "compose": False},
                {
                    "name": "install-service-app-user.sh",
                    "scope": "user",
                    "subsystem": "systemd",
                },
            ]
        ),
        "reserved subsystem compositor name",
    )


def test_actions_override():
    # The action set is data-driven: passing actions= extends recognition.
    result = bin_composers(
        [{"name": "status-sysctl.sh"}, {"name": "status-modules.sh"}],
        actions=["status"],
    )
    check(
        "custom action composes",
        [c["name"] for c in result],
        ["status.sh"],
    )


def test_explicit_action_is_independent_of_filename():
    result = bin_composers(
        [
            {"name": "config-install.sh", "action": "install"},
            {"name": "refresh-config.sh", "action": "install", "scope": "user"},
            {"name": "ordinary-helper.sh"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "explicit action composes filename-independent commands",
        by_name["install.sh"]["run_all"],
        ["config-install.sh"],
    )
    check(
        "explicit action keeps explicit scope metadata",
        by_name["install-user.sh"]["run_all"],
        ["refresh-config.sh"],
    )


def test_unknown_explicit_action_raises():
    check_raises(
        "unknown explicit action fails loud",
        lambda: bin_composers([{"name": "config-install.sh", "action": "deploy"}]),
        "unknown action",
    )


def test_disarm_metadata_does_not_affect_grouping_or_compositors():
    result = bin_composers(
        [
            {
                "name": "build-go-app.sh",
                "subsystem": "go",
                "origin_subsystems": ["go", "generator"],
                "bypass_scopes": ["go"],
                "contributors": ["deployment:demo", "subsystem:go"],
            }
        ]
    )
    check(
        "provenance does not create extra groups",
        [item["name"] for item in result],
        ["build-go.sh", "build.sh"],
    )
    for item in result:
        check(
            f"{item['name']} does not aggregate child disarm metadata",
            any(field in item for field in ("origin_subsystems", "bypass_scopes", "bypass")),
            False,
        )
        check(
            f"{item['name']} retains contributor attribution",
            item["contributors"],
            ["deployment:demo", "subsystem:go"],
        )


def test_phase_lanes_order_compositor_run_all():
    # Simulation of the apt-cacher-rs shape: systemd install bins arrive in
    # BINS first (vars phase), rust + sysusers later (gen phase). Lanes must
    # schedule identity -> main -> units regardless of arrival order.
    result = bin_composers(
        [
            {"name": "install-service.sh", "subsystem": "systemd", "phase": "units"},
            {"name": "install-rust.sh"},
            {"name": "install-sysusers.sh", "phase": "identity"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "identity precedes main precedes units",
        by_name["install.sh"]["run_all"],
        ["install-sysusers.sh", "install-rust.sh", "install-systemd.sh"],
    )


def test_phase_records_sinks_last():
    result = bin_composers(
        [
            {"name": "install-link-records.sh", "subsystem": "links", "phase": "records"},
            {"name": "install-service.sh", "subsystem": "systemd", "phase": "units"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "records after units",
        by_name["install.sh"]["run_all"],
        ["install-systemd.sh", "install-links.sh"],
    )


def test_phase_stable_within_lane():
    result = bin_composers(
        [
            {"name": "install-b.sh"},
            {"name": "install-a.sh"},
            {"name": "install-c.sh", "phase": "identity"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "within-lane order follows BINS order",
        by_name["install.sh"]["run_all"],
        ["install-c.sh", "install-b.sh", "install-a.sh"],
    )


def test_phase_compositor_takes_earliest_leaf_lane():
    result = bin_composers(
        [
            {"name": "install-a.sh", "subsystem": "hybrid", "phase": "records"},
            {"name": "install-b.sh", "subsystem": "hybrid", "phase": "identity"},
            {"name": "install-c.sh"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "subsystem compositor lands in earliest leaf lane",
        by_name["install.sh"]["run_all"],
        ["install-hybrid.sh", "install-c.sh"],
    )
    check(
        "compositor members ordered by lane",
        by_name["install-hybrid.sh"]["run_all"],
        ["install-b.sh", "install-a.sh"],
    )


def test_unknown_phase_raises():
    check_raises(
        "unknown phase fails loud",
        lambda: bin_composers([{"name": "install-x.sh", "phase": "before-everything"}]),
        "unknown phase",
    )


def test_composes_config_actions():
    result = bin_composers(
        [
            {"name": "config-30proxy.sh"},
            {"name": "config-client-install.sh"},
        ]
    )
    check(
        "composes config actions",
        result,
        [
            {
                "name": "config.sh",
                "action": "config",
                "generated_by": "gen_bins",
                "run_all": ["config-30proxy.sh", "config-client-install.sh"],
                "base_helpers": ["env", "setopts", "loud"],
            },
        ],
    )


def test_config_subsystem_fixed_commands_stay_out_of_config_lane():
    # The CONFIG subsystem's six fixed commands share the config-* namespace.
    # Five arrive compose: False; config-install.sh carries an explicit
    # action: install when it joins the install lane. Neither may land in the
    # config compositor.
    result = bin_composers(
        [
            {"name": "config-assemble.sh", "compose": False},
            {"name": "config-status.sh", "compose": False},
            {"name": "config-inputs.sh", "compose": False},
            {"name": "config-install.sh", "action": "install", "compose": False},
            {"name": "config-30proxy.sh"},
        ]
    )
    names = [c["name"] for c in result]
    check("no config compositor sweep", "config.sh" in names, True)
    config_c = [c for c in result if c["name"] == "config.sh"][0]
    check(
        "config compositor holds only authored generators",
        config_c["run_all"],
        ["config-30proxy.sh"],
    )
    check(
        "config-install.sh excluded despite config- filename",
        "config-install.sh" not in [n for c in result for n in c.get("run_all", [])],
        True,
    )


def test_config_install_explicit_action_beats_filename():
    # When config-install.sh joins the install lane (no compose: False), its
    # explicit action wins over the config- filename grammar.
    result = bin_composers([{"name": "config-install.sh", "action": "install"}])
    names = [c["name"] for c in result]
    check("joins install compositor", "install.sh" in names, True)
    check("no config compositor from explicit install action", "config.sh" in names, False)


def test_composes_uninstall_actions():
    # Rough parity with install: uninstall-*.sh leaves aggregate into an
    # uninstall.sh scope compositor; deployments without uninstall leaves
    # generate nothing (every other test's result list demonstrates that).
    result = bin_composers([{"name": "uninstall-app.sh"}])
    check(
        "composes uninstall actions",
        result,
        [
            {
                "name": "uninstall.sh",
                "action": "uninstall",
                "generated_by": "gen_bins",
                "run_all": ["uninstall-app.sh"],
                "base_helpers": ["env", "setopts", "loud"],
            },
        ],
    )


def test_uninstall_user_scope_inference():
    result = bin_composers(
        [
            {"name": "uninstall-service-user.sh"},
            {"name": "uninstall-user-shell.sh"},
            {"name": "uninstall-system.sh"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "user-suffixed and user-prefixed uninstall leaves join user scope",
        by_name["uninstall-user.sh"]["run_all"],
        ["uninstall-service-user.sh", "uninstall-user-shell.sh"],
    )
    check(
        "plain uninstall leaf stays unscoped",
        by_name["uninstall.sh"]["run_all"],
        ["uninstall-system.sh"],
    )


def test_uninstall_phase_lanes_reverse():
    # Install's invariant is packages -> identity -> main -> units -> records;
    # teardown inverts it: records first, packages last.
    result = bin_composers(
        [
            {"name": "uninstall-pkgs.sh", "phase": "packages"},
            {"name": "uninstall-account.sh", "phase": "identity"},
            {"name": "uninstall-artifacts.sh"},
            {"name": "uninstall-units.sh", "phase": "units"},
            {"name": "uninstall-links.sh", "phase": "records"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "uninstall runs the lanes in reverse",
        by_name["uninstall.sh"]["run_all"],
        [
            "uninstall-links.sh",
            "uninstall-units.sh",
            "uninstall-artifacts.sh",
            "uninstall-account.sh",
            "uninstall-pkgs.sh",
        ],
    )


def test_uninstall_keeps_install_lane_order():
    # Reversal is per-action: uninstall leaves in the same BINS list must not
    # disturb install's forward lane schedule.
    result = bin_composers(
        [
            {"name": "uninstall-links.sh", "phase": "records"},
            {"name": "uninstall-units.sh", "phase": "units"},
            {"name": "install-units.sh", "phase": "units"},
            {"name": "install-links.sh", "phase": "records"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "install keeps forward lane order",
        by_name["install.sh"]["run_all"],
        ["install-units.sh", "install-links.sh"],
    )
    check(
        "uninstall keeps reversed lane order",
        by_name["uninstall.sh"]["run_all"],
        ["uninstall-links.sh", "uninstall-units.sh"],
    )


def test_explicit_uninstall_action_beats_filename():
    # The reclassification path for existing inverse-operation bins (for
    # example a future uninstall-lane remove-link-records.sh): explicit
    # action metadata joins the lane without renaming the script.
    result = bin_composers(
        [
            {"name": "remove-link-records.sh", "action": "uninstall", "phase": "records"},
            {"name": "uninstall-service.sh", "phase": "units"},
        ]
    )
    by_name = {item["name"]: item for item in result}
    check(
        "explicit uninstall action composes filename-independent commands",
        by_name["uninstall.sh"]["run_all"],
        ["remove-link-records.sh", "uninstall-service.sh"],
    )


if __name__ == "__main__":
    test_composes_unscoped_actions()
    test_composes_explicit_and_filename_user_scopes()
    test_excludes_generated_compositors()
    test_absent_bins_are_partitioned_and_not_composed()
    test_explicit_scope_classifies_systemd_install()
    test_compose_false_excludes_library_scripts()
    test_composes_apply_actions()
    test_build_install_apply_coexist()
    test_apply_mixed_ungrouped_and_subsystem_leaves()
    test_subsystem_groups_into_subcompositor()
    test_kernel_leaf_names_create_pure_subsystem_compositors()
    test_subsystem_single_leaf_keeps_compositor()
    test_rejects_reserved_subsystem_compositor_name()
    test_actions_override()
    test_explicit_action_is_independent_of_filename()
    test_unknown_explicit_action_raises()
    test_disarm_metadata_does_not_affect_grouping_or_compositors()
    test_phase_lanes_order_compositor_run_all()
    test_phase_records_sinks_last()
    test_phase_stable_within_lane()
    test_phase_compositor_takes_earliest_leaf_lane()
    test_unknown_phase_raises()
    test_composes_config_actions()
    test_config_subsystem_fixed_commands_stay_out_of_config_lane()
    test_config_install_explicit_action_beats_filename()
    test_composes_uninstall_actions()
    test_uninstall_user_scope_inference()
    test_uninstall_phase_lanes_reverse()
    test_uninstall_keeps_install_lane_order()
    test_explicit_uninstall_action_beats_filename()
