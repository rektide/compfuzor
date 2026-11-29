---
- hosts: all
  vars:
    TYPE: paseo
    INSTANCE: desktop
    PASEO_VERSION: '0.18.1'
    # SHA-256 published in the GitHub release asset metadata. Update with the version.
    PASEO_DEB_SHA256: ac29690d7fb2b7f21c4bfcefab5b534317542948fd88b2a0d8337aa1c8c1ed75
    PASEO_DEB: "Paseo-{{ PASEO_VERSION }}-amd64.deb"
    GET_URLS:
      - url: "https://github.com/getpaseo/paseo/releases/download/v{{ PASEO_VERSION }}/{{ PASEO_DEB }}"
        dest: "{{ SRC }}/{{ PASEO_DEB }}"
        mode: '0644'
    BINS:
      - name: install.sh
        run: "{{ PKGS_BYPASS is deffalsy and USERMODE is deffalsy }}"
        requires_fs: True
        basedir: src
        content: |
          payload={{ PASEO_DEB | quote }}
          printf '%s  %s\n' {{ PASEO_DEB_SHA256 | quote }} "$payload" | sha256sum --check --strict - || exit 1
          sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install --no-remove -y "$PWD/$payload"
    README: |
      # Paseo Desktop

      Installs the official Paseo {{ PASEO_VERSION }} Debian package for amd64.
      `bin/install.sh` checks the pinned SHA-256 before installing through APT.
      Open Paseo from the desktop menu to start its bundled daemon. This
      playbook does not launch the app or configure an agent provider or relay.
  tasks:
    - name: Require an amd64 Debian-family host
      ansible.builtin.assert:
        that:
          - ansible_facts['os_family'] == 'Debian'
          - ansible_facts['architecture'] == 'x86_64'
        fail_msg: This playbook installs the Paseo Desktop amd64 Debian package.
        quiet: True
    - import_tasks: tasks/compfuzor.includes
