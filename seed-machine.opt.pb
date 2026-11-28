---
# Render the machine seed offline, from the same verified assets prepare used.
# seed_root is a fresh staging directory, not a live /opt or an image tree.
- hosts: all
  gather_facts: false
  vars:
    toolkit: "{{ seed_root }}/opt/compfuzor-toolkit"
    repart: "{{ seed_root }}/opt/repart-main"
    compress: "{{ seed_root }}/opt/compress-tools"
    public: "{{ seed_root }}/usr/local"
  tasks:
    - name: Check the input contract
      ansible.builtin.assert:
        that:
          - seed_root is match('^/')
          - seed_revision is match('^[a-f0-9]{7,40}$')
          - seed_arch == 'amd64'
    - name: Create install directories
      ansible.builtin.file:
        path: "{{ item }}"
        state: directory
        mode: '0755'
      loop:
        - '{{ toolkit }}/bin'
        - '{{ toolkit }}/runtime'
        - '{{ repart }}/bin'
        - '{{ repart }}/etc/slot-lib'
        - '{{ repart }}/var'
        - '{{ compress }}/bin'
        - '{{ public }}/bin'
        - '{{ public }}/share/man/man1'
    - name: Render compfuzor-toolkit source
      ansible.builtin.copy:
        src: files/seedctl/
        dest: '{{ toolkit }}/seedctl/'
        mode: '0644'
        directory_mode: '0755'
    - name: Install verified Node in compfuzor-toolkit
      ansible.builtin.command:
        argv: [tar, -xJf, '{{ seed_node }}', --strip-components=1, --no-same-owner, -C, '{{ toolkit }}/runtime']
    - name: Link the private Node entry point
      ansible.builtin.file:
        src: ../runtime/bin/node
        dest: '{{ toolkit }}/bin/node'
        state: link
    - name: Render repart-main entry source
      ansible.builtin.copy:
        src: files/repart/repart.ts
        dest: '{{ repart }}/bin/repart.ts'
        mode: '0644'
    - name: Render repart-main definitions
      ansible.builtin.copy:
        src: files/repart/defs/
        dest: '{{ repart }}/etc/defs/'
        mode: '0644'
        directory_mode: '0755'
    - name: Render repart-main shared modules
      ansible.builtin.copy:
        src: 'files/seedctl/{{ item }}.ts'
        dest: '{{ repart }}/etc/slot-lib/{{ item }}.ts'
        mode: '0644'
      loop: [slots, btrfs, devices, offline, repart-args]
    - name: Keep repart-main and its slot library in separate module scopes
      ansible.builtin.copy:
        content: '{"type":"{{ item.type }}"}'
        dest: '{{ repart }}/{{ item.path }}/package.json'
        mode: '0644'
      loop:
        - {path: '.', type: commonjs}
        - {path: 'etc/slot-lib', type: module}
    - name: Render fstab-option tools
      ansible.builtin.copy:
        src: 'files/compress/{{ item }}.ts'
        dest: '{{ compress }}/bin/{{ item }}.ts'
        mode: '0644'
      loop: [fstab-options, status-fstab-options]
    - name: Mark package provenance
      ansible.builtin.copy:
        dest: '{{ item }}/README.md'
        content: "Compfuzor revision {{ seed_revision }}\n"
        mode: '0644'
      loop: ['{{ toolkit }}', '{{ repart }}', '{{ compress }}']
    - name: Render installed command entry points
      ansible.builtin.copy:
        dest: '{{ public }}/bin/{{ item.name }}'
        mode: '0755'
        content: |
          #!/bin/sh
          exec /opt/compfuzor-toolkit/bin/node /opt/{{ item.script }} "$@"
      loop:
        - {name: seedctl, script: 'compfuzor-toolkit/seedctl/cli.ts'}
        - {name: repart, script: 'repart-main/bin/repart.ts'}
        - {name: fstab-options, script: 'compress-tools/bin/fstab-options.ts'}
        - {name: status-fstab-options, script: 'compress-tools/bin/status-fstab-options.ts'}
    - name: Render repart's package-local entry point
      ansible.builtin.copy:
        src: '{{ public }}/bin/repart'
        dest: '{{ repart }}/bin/repart'
        mode: '0755'
    - name: Install verified public mise and manual
      ansible.builtin.command:
        argv: [tar, -xzf, '{{ seed_mise }}', --strip-components=1, --no-same-owner, -C, '{{ public }}', mise/bin/mise, mise/man/man1/mise.1]
    - name: Put the mise manual in the standard local path
      ansible.builtin.command:
        argv: [mv, --, '{{ public }}/man/man1/mise.1', '{{ public }}/share/man/man1/mise.1']
    - name: Remove the empty intermediate manual directories
      ansible.builtin.command:
        argv: [rmdir, --, '{{ public }}/man/man1', '{{ public }}/man']
