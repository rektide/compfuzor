---
- hosts: all
  vars:
    TYPE: coredns-lan
    LAN_DNS_ACTIVATE: false
    LAN_DNS_HOST: ''  # Optional expected hostname (kernel hostname, exactly).
    _dns_version: '1.15.0'
    _dns_arches:
      x86_64: {arch: amd64, sha: '2495c5b8f3fab6d0a336c397f1227b75406d86e6ec7125744a29df9e936ab8cd'}
      aarch64: {arch: arm64, sha: '73a5bf107c9791d57741ccd59ad138ab00bcd5bb3f62e2e28c999f5c047334a4'}
    _dns_asset: "coredns_{{ _dns_version }}_linux_{{ _dns_arches[ansible_facts.architecture].arch }}.tgz"
    _dns_unit: "{{ NAME }}.service"
    _dns_conf: "/etc/{{ NAME }}"
    _dns_release_dir: "/opt/{{ NAME }}/{{ _dns_version }}"
    _dns_label: '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?'
    _dns_hostname_pattern: '^(?:{{ _dns_label }}[.])+{{ _dns_label }}\Z'

    # Compfuzor renders the unit and config; guarded publication below installs
    # root-owned copies without exposing a service through a staging symlink.
    SYSTEMD_INSTALL: none
    SYSTEMD_THUNK_BYPASS: true
    SYSTEMD_ALIAS: false
    SYSTEMD_UNITS:
      Description: LAN-only caching CoreDNS
      Wants: network-online.target
      After: network-online.target
      StartLimitIntervalSec: '0'
    SYSTEMD_SERVICES:
      Type: exec
      DynamicUser: true
      AmbientCapabilities: CAP_NET_BIND_SERVICE
      CapabilityBoundingSet: CAP_NET_BIND_SERVICE
      NoNewPrivileges: true
      ProtectSystem: strict
      ProtectHome: true
      PrivateTmp: true
      PrivateDevices: true
      ProtectKernelTunables: true
      ProtectKernelModules: true
      ProtectControlGroups: true
      RestrictAddressFamilies: AF_UNIX AF_NETLINK AF_INET AF_INET6
      # Check the actual interface address before every start, even on hosts
      # with ip_nonlocal_bind=1. network-online.target alone is insufficient.
      ExecStartPre: >-
        :/bin/sh -ec 'test -n "$(/usr/sbin/ip -o -4 addr show dev {{ LAN_DNS_IFACE }} to {{ LAN_DNS_BIND }}/32 scope global)"
        || { echo "Waiting for {{ LAN_DNS_BIND }} on {{ LAN_DNS_IFACE }}" >&2; exit 1; }'
      ExecStart: "{{ _dns_release_dir }}/coredns -conf {{ _dns_conf }}/Corefile"
      Restart: on-failure
      RestartSec: 5s
    SYSTEMD_INSTALLS:
      WantedBy: multi-user.target

    ETC_PROP:
      mode: '0700'
    ETC_FILES:
      - name: Corefile
        mode: '0600'
      - name: private.zone
        mode: '0600'

  pre_tasks:
    - name: Check that the profile contains safe interface and DNS names
      ansible.builtin.assert:
        that:
          - LAN_DNS_IFACE | default('') is match('^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,14}$')
          - LAN_DNS_ZONE | default('') is match(_dns_hostname_pattern)
          - LAN_DNS_ZONE | length <= 253
          - LAN_DNS_NS | default('') is match(_dns_hostname_pattern)
          - LAN_DNS_NS | length <= 253
          - LAN_DNS_TLS_NAME | default('') is match(_dns_hostname_pattern)
          - LAN_DNS_TLS_NAME | length <= 253
          - LAN_DNS_UPSTREAMS | default([]) is sequence and LAN_DNS_UPSTREAMS is not string and LAN_DNS_UPSTREAMS is not mapping
          - (LAN_DNS_UPSTREAMS | length) in range(1, 16)
          - ansible_facts.architecture in _dns_arches
          - not (LAN_DNS_ACTIVATE | bool) or LAN_DNS_HOST == '' or ansible_facts.nodename == LAN_DNS_HOST
        fail_msg: Supply a LAN DNS profile for this host and a supported release architecture; see doc/coredns-lan/README.md.

    - name: Validate IPv4 profile and reject local forwarders
      ansible.builtin.command:
        argv:
          - /usr/bin/python3
          - -c
          - |
            from ipaddress import IPv4Address, IPv4Network
            import json
            import sys
            acl = IPv4Network(sys.argv[1])
            bind, target = map(IPv4Address, sys.argv[2:])
            raw_upstreams = json.load(sys.stdin)
            if not all(isinstance(ip, str) for ip in raw_upstreams):
                sys.exit('DoT upstreams must be IPv4 literals written as strings')
            upstreams = [IPv4Address(ip) for ip in raw_upstreams]
            if str(acl) != sys.argv[1] or not acl.prefixlen or bind not in acl or target not in acl:
                sys.exit('Listener and private target must share the configured LAN CIDR')
            if bind == target or any(ip.is_unspecified or ip.is_loopback or ip.is_multicast for ip in (bind, target)):
                sys.exit('Expected distinct LAN unicast listener and target addresses')
            if len(set(upstreams)) != len(upstreams) or any(
                not ip.is_global or ip.is_multicast or ip in acl for ip in upstreams
            ):
                sys.exit('Expected distinct public unicast DoT upstreams outside the LAN')
          - "{{ LAN_DNS_CIDR }}"
          - "{{ LAN_DNS_BIND }}"
          - "{{ LAN_DNS_TARGET }}"
        stdin: "{{ LAN_DNS_UPSTREAMS | to_json }}"
      check_mode: false
      changed_when: false

  tasks:
    - import_tasks: tasks/compfuzor.includes

    - name: Publish and activate only the dedicated DNS service
      when: LAN_DNS_ACTIVATE | bool and not ansible_check_mode
      become: true
      block:
        - name: Preflight the address and both port-53 transports
          ansible.builtin.script:
            cmd: >-
              files/coredns-lan/check-bind.py
              {{ LAN_DNS_IFACE }} {{ LAN_DNS_BIND }} {{ _dns_unit }}
            executable: /usr/bin/python3
          changed_when: false

        - name: Create root-owned live config and release directories
          ansible.builtin.file:
            path: "{{ item }}"
            state: directory
            owner: root
            group: root
            mode: '0755'
          loop:
            - "{{ _dns_conf }}"
            - "{{ _dns_release_dir | dirname }}"
            - "{{ _dns_release_dir }}"

        - name: Fetch the checksum-pinned upstream release
          ansible.builtin.get_url:
            url: "https://github.com/coredns/coredns/releases/download/v{{ _dns_version }}/{{ _dns_asset }}"
            dest: "{{ _dns_release_dir }}/{{ _dns_asset }}"
            checksum: "sha256:{{ _dns_arches[ansible_facts.architecture].sha }}"
            owner: root
            group: root
            mode: '0644'

        - name: Extract the CoreDNS executable from the verified archive
          ansible.builtin.unarchive:
            src: "{{ _dns_release_dir }}/{{ _dns_asset }}"
            dest: "{{ _dns_release_dir }}"
            remote_src: true
            include: [coredns]
            owner: root
            group: root
            mode: '0755'
          register: _dns_binary

        - name: Publish live DNS config
          ansible.builtin.copy:
            src: "{{ ETC }}/{{ item }}"
            dest: "{{ _dns_conf }}/{{ item }}"
            remote_src: true
            owner: root
            group: root
            mode: '0644'
          loop: [Corefile, private.zone]
          register: _dns_config

        - name: Publish the dedicated systemd unit
          ansible.builtin.copy:
            src: "{{ ETC }}/{{ _dns_unit }}"
            dest: "/etc/systemd/system/{{ _dns_unit }}"
            remote_src: true
            owner: root
            group: root
            mode: '0644'
          register: _dns_unit_file

        - name: Enable the service and restart only for changed live inputs
          ansible.builtin.systemd_service:
            name: "{{ _dns_unit }}"
            daemon_reload: "{{ _dns_unit_file.changed }}"
            enabled: true
            state: "{{ 'restarted' if (_dns_binary.changed or _dns_config.changed or _dns_unit_file.changed) else 'started' }}"

        - name: Wait for the dedicated DNS TCP socket
          ansible.builtin.wait_for:
            host: "{{ LAN_DNS_BIND }}"
            port: 53
            timeout: 15

        - name: Confirm the unit owns both DNS sockets
          ansible.builtin.script:
            cmd: >-
              files/coredns-lan/check-bind.py
              {{ LAN_DNS_IFACE }} {{ LAN_DNS_BIND }} {{ _dns_unit }} --active
            executable: /usr/bin/python3
          changed_when: false
