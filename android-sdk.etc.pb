---
# android-sdk -- user-lane Android SDK: bootstrap bin + zsh env/path wiring.
#
# Replaces the retired google-android-*-installer apt family (2026-10-29:
# its platform-tools installer half-configure-collides with Debian
# adbd/dmtracedump files under /usr/lib/android-sdk, and every Google bit
# it shipped was redundant with the fresher user-side SDK). apt keeps only
# what Debian owns cleanly -- udev rules and a JRE for sdkmanager -- via
# PKGS (skippable with -e PKGS_BYPASS=True).
#
#   bin/android-sdk-install.sh (composed via install.sh; run: False so it
#     never auto-runs): lane-aware, self-understanding -- user lane
#     (direct call or install.sh as a user) bootstraps $ANDROID_HOME
#     (default ~/Android/Sdk) with cmdline-tools from CMDLINE_TOOLS_URL,
#     licenses, SDK_PKGS, and adb/fastboot symlinks in ~/.local/bin;
#     system lane (sudo install.sh / --system) only exposes adb/fastboot
#     symlinks into /usr/local/bin. Override the package set with
#     -e sdk_pkgs='[...]'.
#   zim zimenv channel, phase 10/11: ANDROID_HOME/ANDROID_SDK_ROOT exports
#     (android-sdk-env, explicit env-kind module) then path prepends
#     (android-sdk-path, from files/android-sdk/). Import into the account's
#     zim host with bin/install-zim-user.sh.
- hosts: all
  vars:
    TYPE: android-sdk
    INSTANCE: main
    # Current build published on developer.android.com/studio; the
    # sdkmanager channel may run newer (23.0 as of 2026-10). The _latest
    # URL stays valid -- bump the build number when it 404s, or force a
    # manager refresh with android-sdk-install.sh --refresh-cmdline-tools.
    cmdline_tools_build: "15859902"
    cmdline_tools_url: "https://dl.google.com/android/repository/commandlinetools-linux-{{ cmdline_tools_build }}_latest.zip"
    # Absolute (playbook-time HOME): env.export is EnvironmentFile-shaped
    # and the zim env module exports literals -- neither expands $HOME.
    android_home: "{{ lookup('env', 'HOME') }}/Android/Sdk"
    android_sdk_root: "{{ lookup('env', 'HOME') }}/Android/Sdk"
    # sdkmanager no-ops on present packages, so re-running stays cheap.
    # cmdline-tools is deliberately NOT here: the manager cannot replace
    # itself while running (installs a beside-dir "latest-2" instead);
    # manager upgrades ride the pinned bootstrap download above.
    sdk_pkgs:
      - platform-tools
      - build-tools;36.0.0
      - platforms;android-37.1
    ENV_LIST:
      - android_home
      - android_sdk_root
    # Env exports as an explicit env-kind module (not ZIM_ENV promotion):
    # ZIM_ENV hardcodes the zimrc channel, but these belong on zimenv so
    # non-interactive shells (gradle from editors, scripts) see them too.
    # Phase 10 exports; path wiring is a separate concern (below).
    ZIM_MODULES:
      - name: android-sdk-env
        channel: zimenv
        phase: 10
        env:
          ANDROID_HOME: "{{ android_home }}"
          ANDROID_SDK_ROOT: "{{ android_sdk_root }}"
        comment: Android SDK roots for all shells, before PATH wiring.
      # PATH wiring rides the LATE zimrc channel: on this host zim-mise
      # (zimenv phase 20) rebuilds zsh's path from mise's tool view and
      # drops prepends made earlier, so a zimenv-time module never
      # survives. adb/fastboot get ~/.local/bin symlinks in the bootstrap
      # bin as the non-interactive fallback; this module adds
      # sdkmanager/avdmanager/emulator for interactive shells.
      - name: android-sdk-path
        source: android-sdk-path.zsh
        channel: zimrc
        phase: 90
        comment: Android SDK PATH wiring, after mise's path reconstruction.
    PKGS:
      - android-udev-rules
      - default-jre-headless
    BINS:
      - name: android-sdk-install.sh
        # Rides install.sh's run_all (like install-apt.sh) but never
        # auto-runs (run: False) -- composed invocation only. The script
        # self-understands its lane: euid 0 (sudo install.sh) or --system
        # exposes binaries into /usr/local/bin; user invocation (install.sh
        # as a user, or direct) bootstraps the SDK into ~/.local/bin links.
        # Declared scope would fork a separate install-system.sh root, so
        # scope stays undeclared to keep one system entrypoint.
        action: install
        run: False
        content: |
          # Idempotent Android SDK bootstrap + tool exposure -- user-lane
          # replacement for the retired google-android-*-installer apt
          # family. One script, two lanes, self-understanding:
          #
          #   user lane (default; direct call, install-user.sh, or
          #     install.sh as a non-root user): full bootstrap of
          #     $ANDROID_HOME (cmdline-tools from the pinned URL, license
          #     acceptance, sdkmanager packages) + adb/fastboot symlinks
          #     into $HOME/.local/bin.
          #   system lane (--system, or euid 0 e.g. sudo install.sh):
          #     symlink EXPOSURE ONLY into /usr/local/bin -- the SDK tree
          #     is user-owned and root never writes into it.
          #
          # Flags: --user / --system override the euid default;
          # --refresh-cmdline-tools (user lane) re-downloads the manager
          # (old managers cannot parse new repository XML and silently
          # fail to self-upgrade). LOCAL_BINS overrides the symlink
          # target for either lane. If flags grow past this, migrate to
          # a ts bin with parse-args.
          MODE=""
          REFRESH=0
          for arg in "$@"; do
            case "$arg" in
              --system) MODE="system" ;;
              --user) MODE="user" ;;
              --refresh-cmdline-tools) REFRESH=1 ;;
              *)
                echo "android-sdk-install: unknown argument: $arg" >&2
                echo "usage: android-sdk-install.sh [--user|--system] [--refresh-cmdline-tools]" >&2
                exit 2
                ;;
            esac
          done
          if [ -z "$MODE" ]; then
            if [ "$(id -u)" = 0 ]; then MODE="system"; else MODE="user"; fi
          fi

          SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
          URL='{{ cmdline_tools_url }}'
          PKGS="{{ sdk_pkgs | join(' ') }}"
          LOCAL_BINS="${LOCAL_BINS:-}"

          # adb/fastboot symlinks: mise rebuilds zsh's path array, so
          # symlinks -- not PATH prepends -- are the durable mechanism;
          # same convention the retired apt installer used with /usr/bin.
          # sdkmanager is NOT symlink-safe (it resolves its SDK root
          # relative to $0), so it stays reachable via the
          # android-sdk-path zsh module or $ANDROID_HOME.
          link_tools() {
            target_dir="$1"
            if [ "$MODE" = system ] && [ ! -w "$target_dir" ]; then
              sudo mkdir -p "$target_dir"
              for tool in adb fastboot; do
                sudo ln -sf "$SDK/platform-tools/$tool" "$target_dir/$tool"
              done
            else
              mkdir -p "$target_dir"
              for tool in adb fastboot; do
                ln -sf "$SDK/platform-tools/$tool" "$target_dir/$tool"
              done
            fi
          }

          if [ "$MODE" = system ]; then
            [ "$REFRESH" = 0 ] || { echo "android-sdk-install: --refresh-cmdline-tools is user-lane only" >&2; exit 2; }
            [ -x "$SDK/platform-tools/adb" ] || {
              echo "android-sdk-install: no SDK at $SDK -- run the user lane first (install-user.sh or this script as a user)" >&2
              exit 1
            }
            link_tools "${LOCAL_BINS:-/usr/local/bin}"
            echo "android-sdk-install: system exposure ready in ${LOCAL_BINS:-/usr/local/bin}"
            exit 0
          fi

          # ---- user lane: full bootstrap ----
          if ! command -v java >/dev/null 2>&1; then
            echo "android-sdk-install: java is required for sdkmanager" >&2
            echo "  (apt install default-jre-headless, or -e PKGS_BYPASS=True handled it)" >&2
            exit 1
          fi
          command -v curl >/dev/null 2>&1 || { echo "android-sdk-install: curl is required" >&2; exit 1; }
          command -v unzip >/dev/null 2>&1 || { echo "android-sdk-install: unzip is required" >&2; exit 1; }

          mkdir -p "$SDK/cmdline-tools"
          if [ "$REFRESH" = 1 ]; then
            rm -rf "$SDK/cmdline-tools/latest"
          fi
          if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
            tmp="$(mktemp -d)"
            echo "android-sdk-install: fetching cmdline-tools from $URL"
            curl -fL "$URL" -o "$tmp/cmdline-tools.zip"
            unzip -q "$tmp/cmdline-tools.zip" -d "$tmp/unpack"
            rm -rf "$SDK/cmdline-tools/latest"
            mv "$tmp/unpack/cmdline-tools" "$SDK/cmdline-tools/latest"
            rm -rf "$tmp"
          fi

          SVM="$SDK/cmdline-tools/latest/bin/sdkmanager"
          echo "android-sdk-install: accepting licenses"
          # `yes |` under the wrapper's `set -o pipefail`: yes takes SIGPIPE
          # once the manager stops reading and the pipeline dies with 141.
          # Suspend pipefail for exactly this pipeline, then restore it.
          set +o pipefail
          yes | "$SVM" --licenses >/dev/null
          set -o pipefail
          # shellcheck disable=SC2086 -- PKGS entries carry no spaces
          "$SVM" --install $PKGS

          link_tools "${LOCAL_BINS:-$HOME/.local/bin}"
          echo "android-sdk-install: SDK ready at $SDK"
  tasks:
    - import_tasks: tasks/compfuzor.includes
