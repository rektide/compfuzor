---
- hosts: all
  vars:
    TYPE: gmellon
    INSTANCE: git
    # Origin published (github rektide/gmellon, public, main): the jj-archive
    # lane applies wherever jj + node back the runner (workhorse shape).
    # Targets without jj (deck) still render with -e REPO_BYPASS=True and a
    # tree staged into {{DIR}}/repo by hand.
    REPO: https://github.com/rektide/gmellon
    RUST: True
    RUST_BIN: gmellon
    # install-rust.sh symlinks target/release/gmellon into GLOBAL_BINS_DIR.
    # RUST_BIN stays explicit: the workspace also builds harness binaries
    # (src/bin/real_daemon, src/bin/broker_collections) that must NOT be
    # installed -- only the single default RUST_BIN is. No RUST_COPY: user
    # CLI, not a ProtectHome daemon, so symlink-through-DIR is fine.

    # Zsh delivery: gmellon ships its own zimfw plugin inside the checkout
    # (zimfw/init.zsh + functions/), so plugin and binary version together.
    # This is a checkout-owned EXTERNAL module: zmodule's source is an
    # absolute path into the checkout ({{SRC}} = {{DIR}}/repo in the
    # standard layout), which zimfw treats as externally installed
    # (never cloned/updated: see zimfw zmodule usage "If an absolute path is
    # given, the module is considered externally installed and won't be
    # installed or updated by zimfw"). The contributor bridge (gen_zim) drops
    # this fragment into zim/zimrc/active/ and install-zim-user.sh imports it
    # into the effective zim host context.
    # Ordering: the checkout must exist before zimfw rebuilds init.zsh
    # (zmodule eagerly errors on a missing module dir); same-playbook ordering
    # covers this, and a later checkout removal surfaces as ordinary zim
    # drift in status-zim.sh.
    ZIM_MODULES:
      - name: gmellon
        source: "{{SRC}}/zimfw"
        phase: tools
        comment: >
          Zsh completions regenerated from the gmellon binary when newer
          (silent skip when the binary is absent; loading never prompts
          and never touches the environment). The module's former
          SSH_AUTH_SOCK selection was retired 2026-11-05: compfuzor's
          ssh-agent.opt.pb owns SSH_AUTH_SOCK channel policy for all
          shells now.
  tasks:
    - import_tasks: tasks/compfuzor.includes
