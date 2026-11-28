---
# Render the machine seed offline, from the same verified assets prepare used.
# seed_root is a fresh staging directory, not a live /opt or an image tree.
- hosts: all
  gather_facts: false
  vars:
    toolkit: "{{ seed_root }}/opt/compfuzor-toolkit"
    repart: "{{ seed_root }}/opt/repart-main"
    mount_options: "{{ seed_root }}/opt/mount-options"
    public: "{{ seed_root }}/usr/local"
  tasks:
    - name: Check the input contract
      ansible.builtin.assert:
        that:
          - seed_revision is match('^[a-f0-9]{7,40}$')
          - seed_arch == 'amd64'
    - name: Render the static machine toolkit
      ansible.builtin.include_tasks: tasks/mkosi/toolkit-files.yml
      vars:
        toolkit_root: "{{ seed_root }}"
        toolkit_seed: true
    - name: Create runtime and manual directories
      ansible.builtin.file:
        path: "{{ item }}"
        state: directory
        mode: '0755'
      loop:
        - '{{ toolkit }}/runtime'
        - '{{ public }}/share/man/man1'
    - name: Install verified Node in compfuzor-toolkit
      ansible.builtin.command:
        argv: [tar, -xJf, '{{ seed_node }}', --strip-components=1, --no-same-owner, -C, '{{ toolkit }}/runtime']
    - name: Link the private Node entry point
      ansible.builtin.file:
        src: ../runtime/bin/node
        dest: '{{ toolkit }}/bin/node'
        state: link
    - name: Mark package provenance
      ansible.builtin.copy:
        dest: '{{ item }}/README.md'
        content: "Compfuzor revision {{ seed_revision }}\n"
        mode: '0644'
      loop: ['{{ toolkit }}', '{{ repart }}', '{{ mount_options }}']
    - name: Install verified public mise and manual
      ansible.builtin.command:
        argv: [tar, -xzf, '{{ seed_mise }}', --strip-components=1, --no-same-owner, -C, '{{ public }}', mise/bin/mise, mise/man/man1/mise.1]
    - name: Put the mise manual in the standard local path
      ansible.builtin.command:
        argv: [mv, --, '{{ public }}/man/man1/mise.1', '{{ public }}/share/man/man1/mise.1']
    - name: Remove the empty intermediate manual directories
      ansible.builtin.command:
        argv: [rmdir, --, '{{ public }}/man/man1', '{{ public }}/man']
