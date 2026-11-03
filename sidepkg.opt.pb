---
# Package asks -> verified payloads -> independent sysext instances.
# Generation installs the builder and CONFIG receiver; assembly is explicit.
- hosts: all
  vars:
    TYPE: sidepkg
    INSTANCE: main
    ETC: "{{DIR}}/etc"
    ETC_DIR: true
    ETC_LINK_BYPASS: true
    LINKS_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    PKGS_BYPASS: true
    SIDEPKG_PACKAGES: []
    SIDEPKG_INSTANCES_ROOT: "{{DIR}}/var"
    SIDEPKG_EXPOSURE_ROOT: "{{OPTS_DIR}}"
    # Recursive instance rendering runs on the machine assembling packages.
    # Override when that machine's checkout has a different path.
    SIDEPKG_COMPFUZOR_ROOT: "{{playbook_dir}}"
    ENV:
      PATH: /home/deck/.local/share/mise/installs/node/26.8.2/bin:$PATH
    DIRS:
      - var
    ETC_DIRS:
      - packages.d
    ETC_FILES:
      - name: packages.d/00-playbook.conf
        content: |
          # One exact package name or repository/package per line.
          {% for package in SIDEPKG_PACKAGES %}
          {{ package }}
          {% endfor %}
      - name: sidepkg.json
        content: >-
          {{ {'instancesRoot': SIDEPKG_INSTANCES_ROOT,
              'exposureRoot': SIDEPKG_EXPOSURE_ROOT,
              'compfuzor': SIDEPKG_COMPFUZOR_ROOT} | to_nice_json }}
    CONFIG_CONTEXT: canonical
    CONFIG_CONTEXTS_BYPASS: true
    CONFIGS:
      packages.txt:
        name: packages
        processor: concat
        inputs:
          - glob: packages.d/*.conf
            name: packages
            remote: true
    BINS:
      - name: assemble-sysext.ts
        src: assemble-sysext.ts
        raw: true
        run: false
        compose: false
      - name: package.py
        src: package.py
        raw: true
        run: false
        compose: false
      - name: assemble-sysext
        run: false
        compose: false
        deployment_rooted: true
        content: |
          # Explicit arguments are passed straight through; with no arguments,
          # CONFIG supplies the declared package asks.
          if [ "$#" -eq 0 ]; then
            "$DIR/bin/config-assemble.sh" --context canonical packages
          fi
          exec node "$DIR/bin/assemble-sysext.ts" --root "$DIR" "$@"
    README: |
      # {{NAME}}

      `bin/assemble-sysext PACKAGE` resolves and verifies one exact pacman
      package and assembles an unpacked systemd extension. `repo/package` is
      also accepted. Dependencies are recorded, not recursively installed.

      With no arguments, `bin/assemble-sysext` assembles CONFIG's
      `etc/packages.d/*.conf` into `etc/packages.txt`, then processes those asks.
      `SIDEPKG_PACKAGES` seeds `packages.d/00-playbook.conf`; additional drop-ins
      can be supplied through the ordinary CONFIG remote-input interface.

      Each resolved package is rendered through `sysext.opt.pb` with
      `TYPE=sysext`, `INSTANCE=<package-name>`, beneath
      `{{SIDEPKG_INSTANCES_ROOT}}`, exposed at `{{SIDEPKG_EXPOSURE_ROOT}}/sysext-<package>`.
      This requires Ansible and a compfuzor checkout
      on the assembly host: `{{SIDEPKG_COMPFUZOR_ROOT}}` (override with
      `SIDEPKG_COMPFUZOR_ROOT` at generation or `--compfuzor` at assembly).

      `var/<literal-package-ask>` links to that instance's `var/`. For qualified
      asks the slash is retained: `var/extra-3.9/ttf-hack-nerd`. Each instance
      retains versioned generations and a `var/current` extension link.

      Requirements: Node with native TypeScript support, pacman/pacman-conf,
      curl, GnuPG, Python 3 and the archive tools reported by `--help`.
      Generation does not install these tools. Assembly does not use sudo,
      install pacman packages, run package scripts/hooks, or activate sysext.

      `bin/assemble-sysext --help` documents selection and inspection options.
      The package instance's README explains explicit systemd registration.
  tasks:
    - name: Validate sidepkg package declarations
      ansible.builtin.assert:
        that:
          - SIDEPKG_PACKAGES is sequence
          - SIDEPKG_PACKAGES is not string
          - SIDEPKG_PACKAGES is not mapping
        fail_msg: SIDEPKG_PACKAGES must be a list of exact package asks.
    - name: Validate each declared package ask
      ansible.builtin.assert:
        that:
          - item is string
          - item is match('^[A-Za-z0-9_+][A-Za-z0-9_.+@-]*(/[A-Za-z0-9_+][A-Za-z0-9_.+@-]*)?$')
        fail_msg: "Use a literal package name or repository/package: {{item}}"
      loop: "{{SIDEPKG_PACKAGES}}"
    - import_tasks: tasks/compfuzor.includes
