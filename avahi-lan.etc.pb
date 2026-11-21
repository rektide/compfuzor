---
# Preserve an existing Avahi/NSS and DNS-SD installation; do not add services.
# Workhorse: ansible-playbook -i localhost, -c local --limit localhost
#   avahi-lan.etc.pb -e AVAHI_LAN_INTERFACE=eno1
- name: Scope existing Avahi mDNS and DNS-SD to one LAN link
  hosts: all
  gather_facts: false
  tasks:
    - name: Require an explicit, existing link with no interface glob
      ansible.builtin.assert:
        that:
          - AVAHI_LAN_INTERFACE | default('') is match('^[A-Za-z0-9][A-Za-z0-9_.-]{0,14}$')
    - name: Inspect the LAN link
      ansible.builtin.command: ip -j link show dev {{ AVAHI_LAN_INTERFACE }}
      check_mode: false
      changed_when: false
      register: avahi_lan_link
    - name: Check whether resolved is running
      ansible.builtin.command: systemctl is-active --quiet systemd-resolved.service
      check_mode: false
      changed_when: false
      failed_when: avahi_lan_resolved_active.rc not in [0, 3, 4]
      register: avahi_lan_resolved_active
    - name: Read the current resolved mDNS mode
      ansible.builtin.command: resolvectl mdns
      check_mode: false
      changed_when: false
      environment:
        LC_ALL: C
      register: avahi_lan_resolved
      when: avahi_lan_resolved_active.rc == 0
    - name: Verify multicast is available and there is no competing resolved mode
      ansible.builtin.assert:
        that:
          - "'MULTICAST' in (avahi_lan_link.stdout | from_json)[0].flags"
          - "avahi_lan_resolved_active.rc != 0 or 'Global: no' in avahi_lan_resolved.stdout_lines"
        fail_msg: Select a multicast-capable LAN link and retire the resolved mDNS policy first.
    - name: Require the existing Avahi daemon to be active
      ansible.builtin.command: systemctl is-active --quiet avahi-daemon.service
      check_mode: false
      changed_when: false
    - name: Set the Avahi interface allowlist in the existing server configuration
      become: true
      community.general.ini_file:
        path: /etc/avahi/avahi-daemon.conf
        section: server
        option: allow-interfaces
        value: "{{ AVAHI_LAN_INTERFACE }}"
        no_extra_spaces: true
        create: false
        backup: true
      notify: Restart Avahi to apply interface selection
  handlers:
    - name: Restart Avahi to apply interface selection
      become: true
      ansible.builtin.systemd_service:
        name: avahi-daemon.service
        state: restarted
