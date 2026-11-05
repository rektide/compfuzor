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
          families=()
          while [ "$#" -gt 0 ]; do
            case "$1" in
              --sandbox) [ "$#" -ge 2 ] || { usage >&2; exit 2; }; sandbox="$2"; shift 2 ;;
              *) families+=("$1"); shift ;;
            esac
          done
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
          [ "${{'{#'}}families[@]}" -gt 0 ] || exit 0
          echo "font visibility:"
          for family in "${families[@]}"; do
            n=$(fc-list ":family=$family" 2>/dev/null | grep -c . || true)
            printf '  %-40s host faces: %s\n' "$family" "$n"
            if [ -n "$sandbox" ]; then
              m=$(flatpak run --command=fc-list "$sandbox" ":family=$family" 2>/dev/null | grep -c . || true)
              printf '  %-40s %s faces: %s\n' "$family" "$sandbox" "$m"
            fi
          done
    README: |
      # {{NAME}} — pacman packages as verified sysext instances

      Exact pacman package asks become **unpacked, signature-verified systemd
      extension trees** under this directory, each rendered through
      `sysext.opt.pb` and exposed at `{{SIDEPKG_EXPOSURE_ROOT}}/sysext-<package>`.
      Nothing is installed into `/usr`, nothing runs package scripts, and
      nothing is activated until you say so. On Deck, `/opt` is offload-backed:
      assembled payloads survive OS updates.

      ## Lifecycle

          declare asks (etc/packages.d/)  →  bin/assemble-sysext  →  inspect
          →  bin/install-sysext (sudo)    →  bin/status-font (verify)

      ## Bins

      - `bin/assemble-sysext [ASK...]` — resolve, download, verify, unpack.
        With no arguments, assembles the CONFIG ask list (`etc/packages.txt`).
        An ask is one exact package name or `repository/package` per argument.
        Useful flags:
        - `--plan` — resolve and print a JSON plan; download/render nothing
        - `--portable-data` — write `ID=_any` release matching (survives OS
          updates) instead of the default host-pinned matching
        - `--include GLOB` — stage only matching payload members (repeatable;
          licenses always kept). The default is the FULL package payload.
        - `--instances-root DIR`, `--exposure-root DIR`, `--compfuzor DIR`
      - `bin/install-sysext [PACKAGE...]` — deliberate activation (sudo).
        With no arguments, registers every instance under `var/sysext-*`;
        with positional packages, only those. Registers `var/current` as
        `/var/lib/extensions/<instance>` discovery links (existing entries
        are skipped loudly, never replaced), then runs one
        `systemd-sysext refresh` and prints status.
      - `bin/status-font [--sandbox FLATPAK-ID] [FAMILY...]` — read-only.
        Per instance: completed generation / registration / merge state.
        Per named family: exact fontconfig face counts on the host and,
        with `--sandbox`, inside that flatpak (the `/run/host/fonts`
        exposure check — e.g. `--sandbox com.rioterm.Rio`).
      - `bin/config-assemble.sh --context canonical packages` — rebuild the
        ask list from `etc/packages.d/*.conf` without assembling.
      - Each instance directory (`var/sysext-<pkg>/`) carries its own
        `bin/assemble-sysext` for rebuilds and keeps versioned generations
        with receipts; `var/current` selects the active one.

      ## Declaring asks

      `SIDEPKG_PACKAGES` seeds `etc/packages.d/00-playbook.conf`; further
      `.conf` drop-ins add asks (one per line; `#` comments and blanks
      allowed). Removing an ask does **not** delete its instance —
      retirement is explicit (remove the instance directory yourself).

      ## Release matching (host-pinning)

      Default release metadata pins to the assembling host
      (`ID=steamos`, `VERSION_ID=<image>`, `ARCHITECTURE`) — a SteamOS
      update makes that generation ineligible at the next merge until
      rebuilt (one `assemble-sysext` call; the archive is cached).
      `--portable-data` writes `ID=_any` instead: the extension rides
      across updates untouched. Data payloads (fonts) are safe as portable;
      executable packages should stay pinned and rebuild per image.

      ## Trust and receipts

      Artifacts are verified against the system pacman keyring (scratch
      copy; no keyring mutation). Downloaded archives, signatures, ansible
      extra-vars and per-file manifests live under each instance's `var/`.
      Dependencies are recorded, not installed.

      ## Requirements and the PATH caveat

      Assembly needs node (native TS), ansible-playbook, pacman-conf,
      python3, zstd, gpg, curl — generation installs none of them, and
      requires a compfuzor checkout on this host
      (`{{SIDEPKG_COMPFUZOR_ROOT}}`). On this Deck the envdefault helper
      drops `env.export`'s PATH pin (it only exports previously-unset
      keys), so prefix invocations when a bin reports a missing tool.
      The mise shims need mise resolvable — post-registration that is
      /usr/bin/mise, system-wide:

          export PATH=~/.local/share/mise/installs/node/26.8.2/bin:~/.local/share/mise/shims:$PATH

      ## Registration details

      `install-sysext` links `var/current`; a later rebuild therefore needs
      another `systemd-sysext refresh` to re-mount the new generation.
      Refresh considers ALL discovered extensions. Merging makes the
      affected hierarchy read-only until unmerged. **On SteamOS this is
      categorical for pacman: the distribution keeps its pacman database
      inside `/usr` (`DBPath = /usr/lib/holo/pacmandb/` in
      /etc/pacman.conf), so every pacman write op — even `-R` — fails at
      the database lock with `Read-only file system` while `/usr` is
      merged. Unmerge first, pacman, then let `install-sysext`/refresh
      re-merge.** If fontconfig keeps stale caches after a merge, one
      `sudo fc-cache -f` clears them (`status-font` is the instrument
      that tells you).

      Architecture, construction notes, research receipts and history live
      in the compfuzor checkout: `doc/sidepkg/README.md`.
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
