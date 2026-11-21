---
# One instance renders one resolved drop-in. Select the instance with -e @private/<profile>.yml.
- hosts: all
  gather_facts: false
  vars:
    RESOLVED_CLIENT_ACTIVATE: false
    _upstream: "{{ RESOLVED_CLIENT_MODE == 'upstream' }}"
    _dir: "{{ 'resolved.conf.d' if _upstream else 'resolve/static.d' }}"
    _file: "70-{{ INSTANCE }}.{{ 'conf' if _upstream else 'rr' }}"
    _root: "{{ '/etc/systemd' if RESOLVED_CLIENT_ACTIVATE | bool else '/etc/opt/resolved-clients-' ~ INSTANCE }}"
    _label: '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
  tasks:
    - name: Validate profile
      ansible.builtin.assert:
        that:
          - INSTANCE is defined and INSTANCE is match('^' ~ _label ~ '\Z')
          - RESOLVED_CLIENT_MODE | default('') in ['upstream', 'records']
          - RESOLVED_CLIENT_ADDRESS | default('') is match('^(?:(?:0|[1-9][0-9]{0,2})\.){3}(?:0|[1-9][0-9]{0,2})\Z')
          - RESOLVED_CLIENT_ADDRESS.split('.') | map('int') | max < 256
    - name: Validate exact record names
      when: not _upstream
      ansible.builtin.assert:
        that:
          - RESOLVED_CLIENT_ZONE | default('') is match('^(?:' ~ _label ~ '\.)+' ~ _label ~ '\Z')
          - RESOLVED_CLIENT_HOSTS is defined and RESOLVED_CLIENT_HOSTS is sequence and RESOLVED_CLIENT_HOSTS is not string and RESOLVED_CLIENT_HOSTS is not mapping
          - RESOLVED_CLIENT_HOSTS | length > 0
          - RESOLVED_CLIENT_HOSTS | reject('match', '^' ~ _label ~ '\Z') | list | length == 0
          - (RESOLVED_CLIENT_HOSTS | map('length') | max) + 1 + (RESOLVED_CLIENT_ZONE | length) <= 253
    - name: Require static record support before activating records
      when: not _upstream and RESOLVED_CLIENT_ACTIVATE | bool
      ansible.builtin.command: resolvectl --version
      register: _resolved_version
      changed_when: false
      check_mode: false
      failed_when: _resolved_version.rc != 0 or (_resolved_version.stdout.split()[1] | int) < 261
    - name: Render selected instance
      become: true
      block:
        - ansible.builtin.file:
            path: '{{ _root }}/{{ _dir }}'
            state: directory
            mode: '0755'
        - ansible.builtin.copy:
            dest: '{{ _root }}/{{ _dir }}/{{ _file }}'
            mode: '0644'
            content: |
              {% if _upstream %}
              [Resolve]
              DNS=
              DNS={{ RESOLVED_CLIENT_ADDRESS }}
              Domains=~.
              {% else %}
              [
              {% for host in RESOLVED_CLIENT_HOSTS %}
                {"key":{"type":1,"name":"{{ host }}.{{ RESOLVED_CLIENT_ZONE }}"},"address":[{{ RESOLVED_CLIENT_ADDRESS.split('.') | join(',') }}]}{{ ',' if not loop.last else '' }}
              {% endfor %}
              ]
              {% endif %}
          notify: Reload client resolver
  handlers:
    - name: Reload client resolver
      when: RESOLVED_CLIENT_ACTIVATE | bool
      become: true
      ansible.builtin.systemd_service:
        name: systemd-resolved.service
        state: reloaded
