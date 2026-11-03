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
      - name: install-sysext
        run: false
        compose: false
        deployment_rooted: true
        content: |
          # install-sysext [PACKAGE...] — register assembled instances as
          # systemd sysext discovery links, then refresh once. Deliberate
          # activation: uses sudo, per systemd-sysext(8). With no packages,
          # every canonical child instance under var/sysext-* is registered.
          # ln deliberately fails when a discovery name already exists
          # (re-registration is a manual choice); refresh considers ALL
          # discovered extensions, not only these.
          set -eu
          usage() { echo "usage: install-sysext [PACKAGE...]"; }
          case "${1:-}" in -h|--help) usage; exit 0 ;; esac
          cd "$DIR/var"
          if [ "$#" -gt 0 ]; then
            kids=""
            for pkg in "$@"; do
              [ -d "sysext-$pkg" ] || { echo "install-sysext: no instance sysext-$pkg (assemble first)" >&2; exit 1; }
              kids="$kids sysext-$pkg"
            done
          else
            kids=$(for d in sysext-*/; do echo "${d%/}"; done)
            [ -n "$kids" ] || { echo "install-sysext: no instances under $DIR/var" >&2; exit 1; }
          fi
          sudo mkdir -p /var/lib/extensions
          for kid in $kids; do
            current="$DIR/var/$kid/var/current"
            [ -e "$current" ] || { echo "install-sysext: $kid has no completed generation (var/current)" >&2; exit 1; }
            if [ -L "/var/lib/extensions/$kid" ] || [ -e "/var/lib/extensions/$kid" ]; then
              echo "skip $kid: /var/lib/extensions/$kid already exists (deliberate: remove it yourself to re-register)"
              continue
            fi
            sudo ln -s "$current" "/var/lib/extensions/$kid"
            echo "registered $kid -> $current"
          done
          sudo systemd-sysext refresh
          systemd-sysext status || true
      - name: status-font
        run: false
        compose: false
        deployment_rooted: true
        content: |
          # status-font [--sandbox FLATPAK-ID] [FAMILY...]
          # Per instance: completed generation, registration link, merge
          # state. With FAMILY args: fc-list match count on the host and,
          # with --sandbox, inside a flatpak's font view (e.g. com.rioterm.Rio)
          # — the /run/host/fonts exposure check. Read-only; no sudo.
          set -eu
          usage() { echo "usage: status-font [--sandbox FLATPAK-ID] [FAMILY...]"; }
          case "${1:-}" in -h|--help) usage; exit 0 ;; esac
          sandbox=""
          families=""
          while [ "$#" -gt 0 ]; do
            case "$1" in
              --sandbox) [ "$#" -ge 2 ] || { usage >&2; exit 2; }; sandbox="$2"; shift 2 ;;
              *) families="$families $1"; shift ;;
            esac
          done
          # shellcheck disable=SC2086
          set -- $families
          echo "instance state:"
          for d in "$DIR"/var/sysext-*/; do
            kid=$(basename "$d")
            current="$d/var/current"
            gen="no-generation"
            [ -e "$current" ] && gen="current"
            reg="unregistered"
            [ -L "/var/lib/extensions/$kid" ] && reg="registered"
            merged=""
            systemd-sysext status 2>/dev/null | grep -q "$kid" && merged="merged"
            printf '  %-40s %s %s %s\n' "$kid" "$gen" "$reg" "$merged"
          done
          [ "$#" -gt 0 ] || exit 0
          echo "font visibility:"
          for family in "$@"; do
            n=$(fc-list 2>/dev/null | grep -ci "$family" || true)
            printf '  %-40s host fc-list: %s\n' "$family" "$n"
            if [ -n "$sandbox" ]; then
              m=$(flatpak run --command=fc-list "$sandbox" 2>/dev/null | grep -ci "$family" || true)
              printf '  %-40s %s fc-list: %s\n' "$family" "$sandbox" "$m"
            fi
          done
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
