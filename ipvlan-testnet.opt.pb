---
# Scratch-only stage. No common install tasks: never use become, install packages,
# link into /opt or /etc, or create/start a lab (including under --check).
- hosts: localhost
  connection: local
  gather_facts: false
  become: false
  vars:
    TYPE: ipvlan-testnet
  tasks:
    - name: Require an explicit local scratch location and no privilege escalation
      ansible.builtin.assert:
        that:
          - ansible_connection == 'local'
          - not (ansible_become | default(false) | bool)
          - IPVLAN_TESTNET_SCRATCH is defined
          - (IPVLAN_TESTNET_SCRATCH | default('')) is match('^/.+')
        fail_msg: Pass IPVLAN_TESTNET_SCRATCH as the absolute path to a private user-owned scratch directory.

    - name: Identify the local non-root caller (read only)
      ansible.builtin.command: id -u
      check_mode: false
      changed_when: false
      register: _ipvlan_uid

    - name: Inspect scratch root without following a final symlink
      ansible.builtin.stat:
        path: "{{ IPVLAN_TESTNET_SCRATCH }}"
        follow: false
      register: _ipvlan_scratch

    - name: Refuse privileged or non-private staging
      ansible.builtin.assert:
        that:
          - _ipvlan_uid.stdout | int != 0
          - _ipvlan_scratch.stat.isdir | default(false)
          - _ipvlan_scratch.stat.uid | default(-1) == _ipvlan_uid.stdout | int
          - _ipvlan_scratch.stat.mode | default('') == '0700'

    - name: Describe staging without writing files in Ansible check mode
      ansible.builtin.debug:
        msg: "Would copy only the inert kit to a new {{ TYPE }}.* directory under {{ IPVLAN_TESTNET_SCRATCH }}."
      when: ansible_check_mode

    - name: Stage the kit without activating anything
      when: not ansible_check_mode
      block:
        - name: Allocate a fresh private type-derived staging directory
          ansible.builtin.tempfile:
            path: "{{ IPVLAN_TESTNET_SCRATCH }}"
            prefix: ipvlan-testnet.
            state: directory
          register: _ipvlan_stage

        - name: Make the CLI directory
          ansible.builtin.file:
            path: "{{ _ipvlan_stage.path }}/bin"
            state: directory
            mode: '0700'

        - name: Copy the native TypeScript CLI and inventory verbatim
          ansible.builtin.copy:
            src: "files/ipvlan-testnet/{{ item }}"
            dest: "{{ _ipvlan_stage.path }}/bin/{{ item }}"
            mode: "{{ (item == 'ipvlan-testnet.ts') | ternary('0700', '0600') }}"
          loop:
            - ipvlan-testnet.ts
            - model.ts
            - ranked.ts
            - session.ts
            - ranked.json

        - name: Copy the operator guide
          ansible.builtin.copy:
            src: doc/ipvlan-testnet/README.md
            dest: "{{ _ipvlan_stage.path }}/README.md"
            mode: '0600'

        - name: Report the exact inert staging destination
          ansible.builtin.debug:
            msg: "Staged at {{ _ipvlan_stage.path }}; use its bin/ipvlan-testnet.ts plan and render before approving any runtime action."
