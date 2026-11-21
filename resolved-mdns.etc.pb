---
# Supersedes systemd-resolved-multicast.etc.pb and systemd-mdns.etc.pb.
# Their retirement is deliberate operator work; do not run both policy owners.
# Baseline only: no Avahi packages; application DNS-SD migrations are separate.
- hosts: all
  vars:
    TYPE: resolved-mdns
    INSTANCE: main
    # Explicit networkd owners, not interface/config globs. Example:
    # MDNS_LINKS: [{network_file: 20-lan.network, interfaces: [enp1s0]}]
    # Empty renders the artifacts but must not activate system policy. On
    # unmanaged links resolved can default mDNS to yes when globally enabled.
    MDNS_LINKS: []
    PKGS: [systemd-resolved, libnss-resolve, python3]
    ENV:
      MDNS_LINKS_JSON: "{{ MDNS_LINKS | to_json }}"
    ETC_FILES:
      - name: 80-compfuzor-mdns.conf
        content: |
          [Resolve]
          MulticastDNS=yes
      - name: 80-compfuzor-mdns-link.conf
        content: |
          [Network]
          MulticastDNS=yes

          [Link]
          Multicast=yes
      - name: nss-hosts.py
        content: |
          #!/usr/bin/env python3
          """Supply one hosts line for block-in-file --adopt, never a duplicate."""
          import pathlib
          import re
          import sys

          text = pathlib.Path(sys.argv[1]).read_text()
          lines = re.findall(r"^[ \t]*hosts[ \t]*:([^\n]*)", text, re.MULTILINE)
          if len(lines) != 1:
              raise SystemExit("resolved-mdns: expected exactly one hosts: line")
          body, separator, comment = lines[0].partition("#")
          # Keep each existing provider's bracketed actions together. Drop the
          # old mDNS providers AND their actions, rather than stranding a
          # [NOTFOUND=return] in front of resolved. Recompute from the live line
          # on every run so unrelated owner additions are preserved.
          groups = []
          for token in re.findall(r"\[[^\]]*\]|\S+", body):
              if token.startswith("["):
                  if not groups:
                      raise SystemExit("resolved-mdns: orphaned NSS action")
                  groups[-1].append(token)
              else:
                  groups.append([token])
          retained = [group for group in groups
                      if group[0] not in ("files", "resolve")
                      and not re.fullmatch(r"mdns(?:[46])?(?:_minimal)?", group[0])]
          if not any(group[0] == "dns" for group in retained):
              retained.append(["dns"])
          result = "hosts: files resolve " + " ".join(" ".join(g) for g in retained)
          if separator:
              result += " #" + comment
          print(result)
    BINS:
      - name: install-policy.sh
        run: "{{ MDNS_LINKS | length > 0 and INSTALL_RUN_BYPASS is not deftruthy and SYSTEMD_INSTALL_BYPASS is not deftruthy and LINKS_BYPASS is not deftruthy }}"
        content: |
          set -euo pipefail
          {% if not MDNS_LINKS %}
          echo 'resolved-mdns: refusing to install with no explicit networkd links' >&2
          exit 1
          {% endif %}
          if systemctl is-active --quiet avahi-daemon.service avahi-daemon.socket; then
            echo 'resolved-mdns: Avahi is active; retain it with avahi-lan.etc.pb or retire it before switching' >&2
            exit 1
          fi
          # No sudo when already root (same rationale as the apt lane): the
          # image's sudoers secure_path lacks /usr/local/bin, so a sudo'd
          # block-in-file (shebang #!/usr/bin/env node) loses the node bind
          # entirely; provisioning runs as root and never needs the hop.
          SUDO_CMD="sudo"; [ "$(id -u)" = "0" ] && SUDO_CMD=""
          bif=$(command -v "${CONFIG_BLOCK_IN_FILE:-block-in-file}")
          # Validate prerequisites before changing system policy. --adopt must
          # be supported by the receiver's block-in-file (provisioned first).
          "$bif" --help | grep -- --adopt >/dev/null
          python3 {{ (ETC ~ '/nss-hosts.py') | quote }} /etc/nsswitch.conf >/dev/null
          {% for link in MDNS_LINKS %}
          test -f /etc/systemd/network/{{ link.network_file | quote }} || \
            test -f /run/systemd/network/{{ link.network_file | quote }} || \
            test -f /usr/lib/systemd/network/{{ link.network_file | quote }}
          {% endfor %}
          $SUDO_CMD install -D -m 0644 {{ (ETC ~ '/80-compfuzor-mdns.conf') | quote }} \
            /etc/systemd/resolved.conf.d/80-compfuzor-mdns.conf
          {% for link in MDNS_LINKS %}
          $SUDO_CMD install -D -m 0644 {{ (ETC ~ '/80-compfuzor-mdns-link.conf') | quote }} \
            /etc/systemd/network/{{ link.network_file }}.d/80-compfuzor-mdns.conf
          {% endfor %}
          python3 {{ (ETC ~ '/nss-hosts.py') | quote }} /etc/nsswitch.conf | \
            $SUDO_CMD "$bif" --name resolved-mdns-hosts --adopt '^[ \t]*hosts[ \t]*:' \
              --comment '#' --input - --output /etc/nsswitch.conf
      - name: apply-policy.sh
        run: "{{ MDNS_LINKS | length > 0 and INSTALL_RUN_BYPASS is not deftruthy and SYSTEMD_INSTALL_BYPASS is not deftruthy and LINKS_BYPASS is not deftruthy and SYSTEMD_THUNK_BYPASS is not deftruthy }}"
        content: |
          set -euo pipefail
          {% if not MDNS_LINKS %}
          echo 'resolved-mdns: refusing to apply with no explicit networkd links' >&2
          exit 1
          {% endif %}
          if systemctl is-active --quiet avahi-daemon.service avahi-daemon.socket; then
            echo 'resolved-mdns: refusing to activate a competing mDNS responder alongside Avahi' >&2
            exit 1
          fi
          test -f /etc/systemd/resolved.conf.d/80-compfuzor-mdns.conf
          {% if MDNS_LINKS | length > 0 %}
          # Reload definitions, then reconfigure ONLY declared trusted links.
          # Never restart networkd or the host networking service.
          sudo networkctl reload
          {% for link in MDNS_LINKS %}
          sudo networkctl reconfigure {{ link.interfaces | map('quote') | join(' ') }}
          {% endfor %}
          {% endif %}
          sudo systemctl enable systemd-resolved.service
          # reload-or-restart uses reload on modern resolved and a controlled
          # resolver-only restart on older releases. daemon-reload is not enough.
          sudo systemctl reload-or-restart systemd-resolved.service
      - name: status.sh
        content: |
          set -euo pipefail
          systemctl is-active systemd-resolved.service
          resolvectl status
          grep -E '^[[:space:]]*hosts[[:space:]]*:' /etc/nsswitch.conf
    README: |
      Hostname mDNS baseline; no Avahi daemon, libraries or libnss-mdns selected.
      Existing Avahi packages are NOT purged automatically. Retain existing
      Avahi DNS-SD integrations with avahi-lan.etc.pb instead of running both.

      Set MDNS_LINKS to explicit networkd .network owners and real interfaces.
      With no declared links, installation and application of the policy are
      disabled. Drop-ins work for owners in /etc, /run or /usr/lib; verify the
      selected .network actually owns each declared link.
      Untrusted links must have MulticastDNS=no in their owning manager.
      An explicit allowlist of .network files does not disable mDNS on other
      links: resolved can default unmanaged links to yes when globally enabled.
      Do not apply on a mixed host without separate policy for those links.
      For NetworkManager use its persistent per-connection resolved integration.

      Requires block-in-file with --adopt on PATH (or CONFIG_BLOCK_IN_FILE),
      installed before this policy. The existing hosts line is adopted in place,
      files/resolve lead, other providers/actions survive, and dns falls back.
      Deliberately does not replace resolv.conf: libnss-resolve supplies the NSS
      path; non-NSS DNS clients still need the host's resolved stub integration.

      Run bin/install-policy.sh then bin/apply-policy.sh after generation if
      automatic actions were bypassed. SYSTEMD_THUNK_BYPASS skips application;
      LINKS_BYPASS skips policy installation. Neither removes older drop-ins.
      Retire conflicting predecessor policy explicitly before activating this
      role. Permit UDP 5353 and multicast on trusted links in the firewall.
      Verify from another host (getent ahosts peer.local and resolvectl query),
      including IPv4/IPv6, forbidden links, reboot and ordinary DNS fallback.
  pre_tasks:
    - name: "Compfuzor: resolved mDNS requires the system scope"
      ansible.builtin.fail:
        msg: "resolved-mdns: USERMODE is unsupported; this is system network/NSS policy"
      when: USERMODE is deftruthy
    - name: Check for an active or socket-activated Avahi owner
      ansible.builtin.command: systemctl is-active --quiet avahi-daemon.service avahi-daemon.socket
      register: resolved_mdns_avahi
      check_mode: false
      changed_when: false
      failed_when: resolved_mdns_avahi.rc not in [0, 3, 4]
      when:
        - MDNS_LINKS | length > 0
        - INSTALL_RUN_BYPASS is not deftruthy
        - SYSTEMD_INSTALL_BYPASS is not deftruthy
        - LINKS_BYPASS is not deftruthy
    - name: Reject resolved responder policy while Avahi owns mDNS
      ansible.builtin.assert:
        that: resolved_mdns_avahi.rc != 0
        fail_msg: Retain Avahi with avahi-lan.etc.pb or retire its service and activation socket before switching.
      when: resolved_mdns_avahi is not skipped
    - name: "Compfuzor: validate explicit trusted networkd owners"
      ansible.builtin.assert:
        that:
          - item.network_file is match('^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.network$')
          - item.interfaces is sequence and item.interfaces is not string
          - item.interfaces | length > 0
          - item.interfaces | select('match', '^[A-Za-z0-9_-][A-Za-z0-9_.:-]*$') | list | length == item.interfaces | length
      loop: "{{ MDNS_LINKS }}"
  tasks:
    - import_tasks: tasks/compfuzor.includes
