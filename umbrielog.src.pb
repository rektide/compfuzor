---
# compfuzor-umbrielog — source build + session-scoped journal producer.
- hosts: all
  vars:
    TYPE: umbrielog
    INSTANCE: git
    USERMODE: true
    # No secondary ~/.local/opt alias is needed for this user deployment.
    FS_SRCS_BYPASS: true

    REPO: https://tangled.org/jauntywunderkind.bsky.social/umbrielog
    # Published on main; build the immutable revision, not the moving branch.
    GIT_VERSION: 2297e54372feaeb77d5a94e01715de0ed97c43fe
    ARCHIVE_DOWNLOAD: false
    # Cargo resolves path dependencies relative to the actual checkout, not
    # the Compfuzor repo symlink. Keep the source siblings at these names.
    GIT_DIR: "{{ DIR }}/source/umbrielog"
    SRC: "{{ GIT_DIR }}"
    UMBRIEL_RS_REV: 30fb116e1ed9c8337e1dbf78f1fe58991d9262c3
    KUBELESS_REV: 88d1ff016245a9f2ccaeaa9e6f50f71b95d33926
    # USERMODE selects the existing SRCS_DIR root (normally ~/src).
    UMBRIEL_RS_REPO: "{{ SRCS_DIR }}/umbriel-rs"
    KUBELESS_REPO: "{{ SRCS_DIR }}/kubeless"
    _umbrielog_siblings:
      - {name: umbriel-rs, repo: "{{ UMBRIEL_RS_REPO }}", revision: "{{ UMBRIEL_RS_REV }}"}
      - {name: kubeless, repo: "{{ KUBELESS_REPO }}", revision: "{{ KUBELESS_REV }}"}
    UMBRIELOG_RUST_TOOLCHAIN: nightly-2026-10-14

    SYSTEMD_SERVICE: umbriel-activity
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_ENABLE: true
    # Enable for the session target, but never start/restart a live desktop
    # service as a side effect of installing the unit.
    SYSTEMD_START: false
    # Match the pinned producer/systemd/umbriel-activity.service. The
    # compositor owns the target and supplies UMBRIEL_SOCKET to the manager.
    SYSTEMD_UNITS:
      Description: Umbriel stable active-window observations
      Documentation: https://github.com/rektide/umbriel-rs
      After: umbriel.service
      PartOf: umbriel-session.target
      StartLimitIntervalSec: 60
      StartLimitBurst: 5
    SYSTEMD_SERVICES:
      Type: simple
      ExecStart: '%h/.local/bin/umbriel-activity --output journal'
      Restart: on-failure
      RestartSec: 3
      TimeoutStartSec: 10
      TimeoutStopSec: 5
      StandardOutput: 'null'
      StandardError: journal
      SyslogIdentifier: umbriel-activity
      NoNewPrivileges: 'yes'
      RestrictAddressFamilies: AF_UNIX
      UMask: '0077'
    SYSTEMD_INSTALLS:
      WantedBy: umbriel-session.target

    BINS:
      - name: build.sh
        content: |
          require_pin() {
              local head changes
              head=$(git -C "$1" rev-parse --verify HEAD)
              changes=$(git -C "$1" status --porcelain --untracked-files=all)
              if [ "$head" != "$2" ] || [ -n "$changes" ]; then
                  printf >&2 'umbrielog: expected a clean checkout of %s at %s; inspect it and rerun the playbook\n' "$2" "$1"
                  return 1
              fi
          }
          cd "$DIR/source/umbrielog"
          require_pin "$PWD" {{ GIT_VERSION | quote }}
          require_pin ../umbriel-rs {{ UMBRIEL_RS_REV | quote }}
          require_pin ../kubeless {{ KUBELESS_REV | quote }}

          # Two workspaces / lockfiles: the root contains only the reader.
          export CARGO_TARGET_DIR="$DIR/target"
          rustup run {{ UMBRIELOG_RUST_TOOLCHAIN | quote }} cargo build --release --locked -p umbrielog
          rustup run {{ UMBRIELOG_RUST_TOOLCHAIN | quote }} cargo build --release --locked --manifest-path producer/Cargo.toml
      - name: install-umbrielog.sh
        phase: main
        scope: [user]
        content: |
          "${DIR}/bin/build.sh"
          bindir="$HOME/.local/bin"
          mkdir -p -- "$bindir"
          for name in umbrielog umbriel-activity; do
              artifact="$DIR/target/release/$name"
              dest="$bindir/$name"
              if [ ! -L "$dest" ] && [ -x "$dest" ] && cmp -s -- "$artifact" "$dest"; then
                  continue
              fi
              tmp=$(mktemp -- "$bindir/.$name.XXXXXX")
              trap 'rm -f -- "$tmp"' EXIT
              install -m 0755 -- "$artifact" "$tmp"
              mv -fT -- "$tmp" "$dest"
              trap - EXIT
          done

    README: |
      # umbrielog-git — Umbriel activity history

      Builds the `umbrielog` journal reader and the `umbriel-activity` producer
      from Tangled `main` at `{{ GIT_VERSION }}`. The build requires rustup with
      `{{ UMBRIELOG_RUST_TOOLCHAIN }}`, a C build toolchain, Git, pkg-config, and
      systemd development headers (Debian: `build-essential git pkg-config
      libsystemd-dev`; Arch: `base-devel git pkgconf systemd-libs`). Node.js is
      used by Compfuzor's native link installer. Install prerequisites separately;
      this playbook runs as the desktop user, not as root.

      ## Source setup

      By default the producer's dependencies are fetched from `umbriel-rs`
      and `kubeless` under Compfuzor's user `SRCS_DIR` (normally `~/src`).
      A non-colocated jj workspace needs `jj` on PATH so the playbook can
      find its Git store. Only the pinned Git commits are built; uncommitted
      working-copy changes are not used. The required Umbriel Rust pin is
      `{{ UMBRIEL_RS_REV }}`; the Kubeless pin is `{{ KUBELESS_REV }}`.

      No private profile is needed for that layout. For other locations, use
      `UMBRIEL_RS_REPO` and/or `KUBELESS_REPO` in an optional private profile
      (see `AGENTS.md`). Each accepts an absolute local path, including a Git
      store, or a Git URL that can supply the pin. The public remotes checked
      did not supply both pins.

      ```yaml
      UMBRIEL_RS_REPO: /path/to/umbriel-rs
      KUBELESS_REPO: /path/to/kubeless.git
      ```

      ## Install as the desktop user

      From the Compfuzor checkout:

      ```sh
      rustup toolchain install {{ UMBRIELOG_RUST_TOOLCHAIN }}
      ansible-playbook -i 'localhost,' -c local umbrielog.src.pb
      "$HOME/src/umbrielog-git/bin/install-user.sh"
      ```

      The playbook checks out the three repositories under `source/` and stages
      the unit. `install-user.sh` runs `install-umbrielog.sh` first to put both
      binaries in `~/.local/bin`, then `install-service-umbriel-activity-user.sh`
      to publish `~/.config/systemd/user/umbriel-activity.service`,
      reloads the user manager, and enables the unit for `umbriel-session.target`.
      It does not start or restart anything. The target is supplied by the
      compositor, which also imports `UMBRIEL_SOCKET` into the user manager.
      The producer starts with the next Umbriel session and stops with it.

      To apply an upgrade immediately, restart **only the producer** after
      confirming the Umbriel session target is active and its socket is set:

      ```sh
      systemctl --user is-active umbriel-session.target
      systemctl --user show-environment | grep '^UMBRIEL_SOCKET='
      systemctl --user restart umbriel-activity.service
      ```

      Check with `systemctl --user status umbriel-activity.service`,
      `journalctl --user -u umbriel-activity.service`, and `umbrielog history --help`.
      The journal can contain application IDs and window titles; review your
      journal access and retention before enabling the producer.

  tasks:
    - import_tasks: tasks/compfuzor.includes

    - name: Resolve local pinned Cargo sources (including non-colocated jj stores)
      ansible.builtin.shell: |
        case "$CF_SOURCE" in
          /*)
            if git -C "$CF_SOURCE" cat-file -e "$CF_PIN^{commit}" 2>/dev/null; then
              printf '%s\n' "$CF_SOURCE"
            elif [ -d "$CF_SOURCE/.jj" ] &&
                 store=$(jj --ignore-working-copy -R "$CF_SOURCE" git root) &&
                 git --git-dir="$store" cat-file -e "$CF_PIN^{commit}"; then
              printf '%s\n' "$store"
            else
              printf >&2 'umbrielog: %s cannot supply %s; check the repo path, the pin, and (for jj workspaces) that jj is on PATH\n' "$CF_SOURCE" "$CF_PIN"
              exit 1
            fi
            ;;
          '') printf >&2 'umbrielog: empty Git source for %s\n' "$CF_PIN"; exit 1 ;;
          *) printf '%s\n' "$CF_SOURCE" ;; # URL: let Git fetch the pinned commit.
        esac
      environment:
        CF_SOURCE: "{{ item.repo }}"
        CF_PIN: "{{ item.revision }}"
      loop: "{{ _umbrielog_siblings }}"
      loop_control:
        label: "{{ item.name }}"
      register: _umbrielog_resolved_sources
      changed_when: false
      check_mode: false
      when: REPO_BYPASS is deffalsy and GIT_BYPASS is deffalsy

    # REPOS derives destination names from URL basenames. These two need
    # fixed sibling names even when sourced from a Git backend named .git.
    - name: Check out pinned Cargo siblings into the deployment
      ansible.builtin.git:
        repo: "{{ item.stdout }}"
        dest: "{{ DIR }}/source/{{ item.item.name }}"
        version: "{{ item.item.revision }}"
        refspec: "+{{ item.item.revision }}:refs/compfuzor/pin"
        update: "{{ GIT_UPDATE | default(true) | bool }}"
      loop: "{{ _umbrielog_resolved_sources.results }}"
      loop_control:
        label: "{{ item.item.name }} @ {{ item.item.revision }}"
      when: REPO_BYPASS is deffalsy and GIT_BYPASS is deffalsy
