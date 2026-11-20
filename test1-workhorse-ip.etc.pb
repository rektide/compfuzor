---
# Workhorse LAN address for the private ATProto testnet test1.voodoowarez.com.
# This is a separate secondary address, NOT the existing k3s node IP.
# Before use, obtain an allocation from the LAN/DHCP administrator, ensure it
# is outside the pool or reserved, and check for conflicts. No allocation is
# implied by an apparently unused address. Inventory may supply the two TEST1
# variables; extra-vars work too. Example (replace the placeholder):
#
# ansible-playbook -i ~/.ansible/k3s -c local test1-workhorse-ip.etc.pb \
#   --limit workhorse -e TEST1_ADDRESS_CIDR=<allocated-rfc1918-address/prefix> \
#   -e TEST1_ALLOCATION_CONFIRMED=true
#
# Only run after reviewing the target and the generated plan. The generated
# bin/apply.sh delivers and activates network configuration when invoked.
# A private address on the LAN is not isolation: binding, firewall, DNS,
# routing and service access need separate decisions. It is not a public IP,
# DNS record, NAT/port-forward or testnet deployment.
- hosts: all
  gather_facts: false
  tasks:
    - name: Require an explicitly allocated testnet address
      ansible.builtin.assert:
        that:
          - TEST1_ADDRESS_CIDR is defined
          - TEST1_ADDRESS_CIDR | default('') | length > 0
          - TEST1_ALLOCATION_CONFIRMED | default(false) | bool
          - ADDRESS_CIDR is not defined
          - NAME | default('systemd-iface-extra-addr-eno1-test1') == 'systemd-iface-extra-addr-eno1-test1'
          - INSTANCE | default('eno1') == 'eno1'
        fail_msg: >-
          Supply TEST1_ADDRESS_CIDR and TEST1_ALLOCATION_CONFIRMED=true after
          securing an allocation; do not override ADDRESS_CIDR directly.

    - name: Validate an RFC1918 host address and prefix
      ansible.builtin.command:
        argv:
          - python3
          - -c
          - |
            import ipaddress, sys
            try:
                value = sys.argv[1]
                if '/' not in value:
                    raise ValueError('CIDR prefix required')
                iface = ipaddress.IPv4Interface(value)
                pools = [ipaddress.IPv4Network(p) for p in ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16')]
                if not any(iface.ip in pool for pool in pools):
                    raise ValueError('address must be RFC1918')
                if iface.network.prefixlen < 31 and iface.ip in (iface.network.network_address, iface.network.broadcast_address):
                    raise ValueError('network or broadcast address')
                if iface.ip == ipaddress.IPv4Address('192.168.1.8'):
                    raise ValueError('address is already the Workhorse k3s node IP')
            except ValueError as error:
                sys.exit(str(error))
          - "{{ TEST1_ADDRESS_CIDR }}"
      changed_when: false

    - name: Read the target hostname
      ansible.builtin.command: hostname
      register: test1_target_hostname
      changed_when: false

    - name: Refuse a target other than Workhorse
      ansible.builtin.assert:
        that:
          - test1_target_hostname.stdout == 'workhorse.hosts.voodoowarez.com'
        fail_msg: This playbook is scoped to Workhorse; check the inventory and connection.

- import_playbook: systemd-iface-extra-addr.etc.pb
  vars:
    INSTANCE: eno1
    NAME: systemd-iface-extra-addr-eno1-test1
    ADDRESS_CIDR: "{{ TEST1_ADDRESS_CIDR }}"
