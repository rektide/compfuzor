---
# One resolved package = one Compfuzor instance. The sidepkg assembler invokes
# this playbook locally before filling var/; rendering alone fetches nothing.
- hosts: all
  vars:
    TYPE: sysext
    ETC: "{{DIR}}/etc"
    ETC_DIR: true
    ETC_LINK_BYPASS: true
    LINKS_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    PKGS_BYPASS: true
    SIDEPKG_MANAGER_DIR: "{{OPTS_DIR}}/sidepkg-main"
    SIDEPKG_INSTANCES_ROOT: "{{SIDEPKG_MANAGER_DIR}}/var"
    SIDEPKG_EXPOSURE_ROOT: "{{OPTS_DIR}}"
    SIDEPKG_EXPOSURE_BYPASS: false
    DIR: "{{SIDEPKG_INSTANCES_ROOT}}/sysext-{{INSTANCE}}"
    SIDEPKG_PACKAGE: "{{INSTANCE}}"
    ENV:
      PATH: /home/deck/.local/share/mise/installs/node/26.8.2/bin:$PATH
    DIRS:
      - var
    ETC_FILES:
      - name: package.json
        content: >-
          {{ {'package': SIDEPKG_PACKAGE, 'instance': INSTANCE,
              'manager': SIDEPKG_MANAGER_DIR} | to_nice_json }}
    BINS:
      - name: assemble-sysext
        run: false
        compose: false
        deployment_rooted: true
        content: |
          exec {{ (SIDEPKG_MANAGER_DIR ~ '/bin/assemble-sysext') | quote }} {{ SIDEPKG_PACKAGE | quote }} "$@"
    README: |
      # {{NAME}}

      Package ask: `{{SIDEPKG_PACKAGE}}`. Canonical package/INSTANCE: `{{INSTANCE}}`.
      Manager: `{{SIDEPKG_MANAGER_DIR}}`.

      `bin/assemble-sysext` rebuilds through the manager, preserving prior
      generations. `var/current` points to the completed unpacked extension.
      Archive receipts and manifests remain outside the merged payload tree.
      Rendering this playbook alone does not assemble any package.

      Explicit registration after inspecting the build (operator terminal):

          sudo mkdir -p /var/lib/extensions
          sudo ln -s '{{DIR}}/var/current' '/var/lib/extensions/{{NAME}}'
          sudo systemd-sysext refresh

      The link command intentionally fails if that discovery name already
      exists. It registers a stable current link, so later builds require a
      refresh to update the mounted view. Refresh affects all discovered
      extensions; inspect `systemd-sysext list` and `status` first.

      Only the registration link lives on /var; the payload stays beneath
      this deployment. On Deck, /opt is backed by persistent home storage.
      Default sysext merging makes the affected hierarchy read-only. A usr-only
      extension leaves /opt untouched. Package /opt payloads need a backing
      location outside /opt before activation; use SIDEPKG_INSTANCES_ROOT to
      choose one. General packages can have unmet dependencies, skipped hooks,
      host file collisions or ABI requirements: assembly is not installation.

      The default release metadata matches the build host. Portable-data
      matching is an explicit builder option. Root-controlled publication and
      boot activation are separate operator choices; neither happens on build.
  tasks:
    - name: Require a resolved package instance
      ansible.builtin.assert:
        that:
          - INSTANCE is defined
          - INSTANCE is string
          - INSTANCE is match('^[A-Za-z0-9_+][A-Za-z0-9_.+@-]*$')
        fail_msg: Supply INSTANCE as the resolved pacman package name.
    # Preflight runs before compfuzor.includes, but must use the very same
    # base defaults (including USERMODE and explicit overrides) as the render.
    - import_tasks: tasks/compfuzor/vars_base.tasks
      tags: [sidepkg-preflight]
    - name: Inspect standalone exposure
      ansible.builtin.stat:
        path: "{{SIDEPKG_EXPOSURE_ROOT}}/sysext-{{INSTANCE}}"
        follow: false
      register: sidepkg_exposure
      when: not (SIDEPKG_EXPOSURE_BYPASS | bool) and DIR != SIDEPKG_EXPOSURE_ROOT ~ '/sysext-' ~ INSTANCE
      tags: [sidepkg-preflight]
    - name: Refuse a foreign standalone exposure
      ansible.builtin.assert:
        that:
          - not sidepkg_exposure.stat.exists or (sidepkg_exposure.stat.islnk | default(false) and sidepkg_exposure.stat.lnk_source == DIR)
        fail_msg: "Exposure path collision at {{SIDEPKG_EXPOSURE_ROOT}}/sysext-{{INSTANCE}}; refusing to replace it."
      when: not (SIDEPKG_EXPOSURE_BYPASS | bool) and DIR != SIDEPKG_EXPOSURE_ROOT ~ '/sysext-' ~ INSTANCE
      tags: [sidepkg-preflight]
    - import_tasks: tasks/compfuzor.includes
    - name: Expose standalone instance
      ansible.builtin.file:
        src: "{{DIR}}"
        dest: "{{SIDEPKG_EXPOSURE_ROOT}}/sysext-{{INSTANCE}}"
        state: link
        force: false
      when: not (SIDEPKG_EXPOSURE_BYPASS | bool) and DIR != SIDEPKG_EXPOSURE_ROOT ~ '/sysext-' ~ INSTANCE
