---
# kanata-deck.srv.pb — SteamOS deck host wrapper for kanata.srv.pb.
#
#   ansible-playbook -i ~/.ansible/deck kanata-deck.srv.pb -e @vars/kanata-deck.yaml
#
# The wrapper exists because declaration-level overrides (LINKS, the
# activate-deck.sh BINS entry, SYSTEMD_UNITS) must sit at play-var level:
# extra vars (-e) outrank set_fact, so kanata.srv.pb's framework merges
# (links.mjs staging, unit/sysusers link records, CONFIG tooling) would be
# silently dropped if these rode -e @vars/kanata-deck.yaml. Wrapper vars
# override the shared playbook's own vars while keeping every framework
# set_fact merge intact (see tests/kanata-deck/render.test.py).
#
# Everything scalar (privilege/bypass flags, roots, KANATA_BIN) lives in
# vars/kanata-deck.yaml for the MAIN render and test redirection — the
# profile pins ETC to the main tree and derives KANATA_BIN from BINS_DIR,
# so it must NOT be applied to other playbooks. The Caps render is a
# separate invocation with plain scalars only: -e '{"BECOME": false}' plus
# the bypass flags and DIRMODE=0755.
#
# Physical layout (see steamos-offload.srv.pb varset rationale): unit and
# identity masters are physical files on the home partition (ETC is the
# offload backing, not DIR/etc), so no managed symlink target hides behind
# the LATER-mounting custom binds (/srv, /etc/opt, /usr/local) — home
# itself is what the masters depend on. Exposure is operator-selected
# STRICT SYMLINKS (final for this slice); boot persistence is unverified
# and no boot-repair/reconciliation service exists or is added. The daemon
# reads its config through the friendly /etc/opt path (ProtectHome=true)
# and runs the binary through the deck-owned /srv/kanata-main/bin symlink,
# allowing staging/validation before any /usr/local/bin access exists.

- import_playbook: kanata.srv.pb
  vars:
    # Re-declared from kanata.srv.pb (extra-var SYSTEMD_UNITS would replace
    # it equally, but keeping every declaration override in one place makes
    # the wrapper the single diff against the shared unit map): same
    # Description/Documentation/Wants/After, plus RequiresMountsFor so the
    # offload binds backing the ExecStart/config aliases are up first.
    # KANATA_DIAL_ENABLED=false in the profile keeps the dial-conditional
    # Requires/BindsTo/JoinsNamespaceOf absent; do not enable dial through
    # this wrapper without re-adding them.
    SYSTEMD_UNITS:
      Description: Kanata keyboard remapper
      Documentation: https://github.com/jtroo/kanata
      Wants: modprobe@uinput.service
      After: modprobe@uinput.service
      RequiresMountsFor:
        - /srv/kanata-main
        - /etc/opt/kanata-main
        - /usr/local

    # Replaces kanata.srv.pb's authored LINKS. The config and udev records
    # match it (same dests/policies); srcs move to the deck layout. The
    # framework still appends the unit and sysusers records from artifacts
    # — do not restate those here.
    LINKS:
      # Daemon-readable config alias: friendly path through the /etc/opt
      # bind. A physical /home src would be unreadable under ProtectHome.
      - src: "{{KANATA_DECK_ETC_OPT}}/kanata-main/kanata.kbd"
        dest: /etc/kanata/config.kbd
        scope: system
        policy: replace
      # udev rule: root consumer, physical master src. Link-only like the
      # rest of the plan — strict symlinks is the operator's final choice
      # and no copy mode is offered.
      - src: "{{ETC}}/50-kanata-uinput.rules"
        dest: /etc/udev/rules.d/50-kanata-uinput.rules
        scope: system
        policy: replace
      # Deck-writable staging alias: real staged binary -> deployment bin.
      # Applied as deck (no root) before first render/validation.
      - id: deck-kanata-runtime
        src: "{{KANATA_DECK_RUNTIME_DIR}}/kanata"
        dest: "{{BINS_DIR}}/kanata"
        scope: system
        policy: fail
      # Root-applied command aliases. policy fail preserves any existing
      # unknown foreign binary at these global names instead of clobber.
      - id: deck-kanata-command
        src: "{{BINS_DIR}}/kanata"
        dest: "{{KANATA_DECK_USR_LOCAL_BIN}}/kanata"
        scope: system
        policy: fail
      - id: deck-node-command
        src: "{{KANATA_DECK_NODE_BIN}}"
        dest: "{{KANATA_DECK_USR_LOCAL_BIN}}/node"
        scope: system
        policy: fail

    # Manual root-only activation helper (files/kanata/activate-deck.sh,
    # templated with these vars). compose:false keeps it out of install.sh
    # composition; run:false keeps the render from invoking it; bypass:false
    # disables the disarm guard entirely — an activation entry point must
    # never be silently skippable through a *_BYPASS knob.
    BINS:
      - name: activate-deck.sh
        src: ../kanata/activate-deck.sh
        compose: false
        run: false
        bypass: false
        basedir: false
