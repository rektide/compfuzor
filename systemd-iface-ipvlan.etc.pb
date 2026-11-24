---
# Render only. An operator-owned, exact-name DHCP .network is a prerequisite
# for publication; attaching these netdevs to a wildcard parent is unsafe.
# Keep INSTANCE, IPVLAN_PARENT_NETWORK (basename without .network),
# IPVLAN_CHILDREN [{name, address, metric}, ...] and IPVLAN_PROBE_PEER in
# an AGENTS.md private profile and pass it with -e @private/<profile>.yml.
- hosts: all
  gather_facts: false
  vars:
    TYPE: systemd-iface-ipvlan
    NETWORKD_CONFIG_DIR: /etc/systemd/network
    _ipvlan_profile:
      parent: "{{ INSTANCE | default('') }}"
      parent_network: "{{ IPVLAN_PARENT_NETWORK | default('') }}"
      children: "{{ IPVLAN_CHILDREN | default([]) }}"
      peer: "{{ IPVLAN_PROBE_PEER | default('') }}"
      link_local: "{{ IPVLAN_CHILD_LINK_LOCAL | default('no') }}"
      ipv6_accept_ra: "{{ IPVLAN_CHILD_IPV6_ACCEPT_RA | default(false) }}"
      network_dir: "{{ NETWORKD_CONFIG_DIR }}"

    BINS:
      - name: ipvlan.py
        raw: true
      - name: handoff.py
        raw: true
      - name: migrate.sh
        compose: false
        content: |
          cmd=(/usr/bin/python3 -I "$DIR/bin/handoff.py" "$DIR/etc/ipvlan.json" "$DIR/etc/ipvlan-handoff.json")
          if [[ "${1:-plan}" == switch ]]; then
            exec /usr/bin/systemd-run --unit=cf-ipvlan-switch-{{ INSTANCE }} --collect --wait --pipe \
              --property=RuntimeMaxSec=3min --property=TimeoutStopSec=5s -- "${cmd[@]}" "$@"
          fi
          exec "${cmd[@]}" "$@"
      - name: preflight.sh
        compose: false
        content: 'exec /usr/bin/python3 "$DIR/bin/ipvlan.py" "$DIR/etc/ipvlan.json" preflight "$@"'
      - name: apply.sh
        compose: false
        content: 'exec /usr/bin/python3 "$DIR/bin/ipvlan.py" "$DIR/etc/ipvlan.json" apply "$@"'
      - name: status-ipvlan.sh
        compose: false
        content: 'exec /usr/bin/python3 "$DIR/bin/ipvlan.py" "$DIR/etc/ipvlan.json" verify "$@"'
    STATUSES: [status-ipvlan.sh]

    README: |
      # L2 IPvlan children of {{ INSTANCE }}

      Ansible renders only. The one parent attachment drop-in adds only IPVLAN=
      entries to {{ IPVLAN_PARENT_NETWORK }}.network; no DHCP, default route or
      DNS setting is changed. The live parent must already use that .network
      basename with an exact [Match] Name={{ INSTANCE }} (including drop-ins).
      Choose static child addresses outside the DHCP pool or reserve them.
      All children have full /22 addresses on the same subnet and distinct
      positive per-address RouteMetric values. The lowest metric should win
      an ordinary unbound route lookup for IPVLAN_PROBE_PEER.
      Child link-local addressing and router advertisements are disabled by
      default (`IPVLAN_CHILD_LINK_LOCAL: 'no'`, `IPVLAN_CHILD_IPV6_ACCEPT_RA: false`).

      - `bin/preflight.sh`: read-only checks of parent scope, DHCP, existing
        devices, and on-disk/live address conflicts. With `--migration-handoff`
        it reports old copies of child addresses on the parent without failing
        for those copies alone; it never changes anything.
      - `bin/apply.sh --publish-only`: run strict preflight, then explicitly
        deliver readable regular copies through LINKS. Does not reload. A
        different actor's reload or a reboot can still activate those files.
      - `bin/apply.sh`: publish, reload networkd if needed, then verify.
      - `bin/status-ipvlan.sh`: verify the published bytes, live parent DHCP,
        children and connected routes, and the probe's selected device/source.

      Apply has no migration bypass. Remove legacy parent declarations and
      addresses deliberately before publication; this deployment does not
      retire them, remove links, roll back, or start/enable any services.
      The LINKS records are copy-only and not part of generic installation.

      For an existing extra-address deployment, `bin/migrate.sh plan` reviews
      the optional IPVLAN_HANDOFF in this profile. See doc/networkd/ipvlan.md
      for the one-time switch and automatic rollback. Regular `apply.sh` never
      runs the migration.

  tasks:
    - name: Validate the private IPvlan profile and compute inert artifacts
      ansible.builtin.command:
        expand_argument_vars: false
        argv:
          - /usr/bin/python3
          - -c
          - "{{ lookup('file', 'files/systemd-iface-ipvlan/ipvlan.py') }}"
          - render
        stdin: "{{ _ipvlan_profile | to_json }}"
      check_mode: false
      changed_when: false
      failed_when: false
      no_log: true
      register: _ipvlan_render

    - name: Require a valid IPvlan profile
      ansible.builtin.assert:
        that: _ipvlan_render.rc == 0
        fail_msg: "{{ _ipvlan_render.stderr | default(_ipvlan_render.msg) }}"

    - name: Set validated IPvlan artifacts and copy-only LINKS plan inputs
      ansible.builtin.set_fact:
        ETC_FILES: "{{ (_ipvlan_render.stdout | from_json)['files'] + [{'name': 'ipvlan-handoff.json', 'content': (IPVLAN_HANDOFF | default({}) | to_nice_json)}] }}"
        LINKS: "{{ (_ipvlan_render.stdout | from_json)['links'] }}"

    - import_tasks: tasks/compfuzor.includes
