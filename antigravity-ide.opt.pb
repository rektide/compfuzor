---
# antigravity-ide.opt.pb — install the Antigravity IDE (standalone) from its update feed
#
# The Linux IDE is a VS Code-fork tar.gz with no package, no floating URL and
# no checksum beside the download button. Its update service (the endpoint
# the IDE itself polls; VS Code's update protocol) publishes the current
# build as JSON with the archive's sha256:
#   GET <AGIDE_UPDATER>/api/update/<platform>/stable/latest
#   -> {url, sha256hash, version (commit), productVersion, timestamp, ...}
# Mapping:
#   platform detection  -> AGIDE_PLATFORM (uname -m) -> linux-x64 | linux-arm64
#   feed                -> AGIDE_UPDATE, resolved once before the includes
#                          from the live feed, or read from a recorded feed
#                          file to pin (see README)
#   payload + verify    -> GET_URLS stages the build-stamped tarball in SRC;
#                          bin/install.sh checks sha256 before extracting
#   install             -> each build extracts to DIR/app-<build> (never
#                          overlaid on another) and the stable DIR/app
#                          symlink is pointed at it; earlier builds stay
#                          until pruned deliberately
#   PATH install        -> DIR/bin/antigravity-ide -> DIR/app/bin/antigravity-
#                          ide, linked into GLOBAL_BINS_DIR with delay:
#                          postRun, so nothing goes on PATH before install.sh
#   desktop entry       -> DESKTOP installs etc/antigravity-ide.desktop for
#                          the user; REPO_DIR points it at the deployment
#                          (the subsystem resolves desktop_file under it)
# The IDE does not update itself from this layout: its Linux updater expects
# a package, so re-running the playbook is the freshen. The IDE's runtime
# libraries are declared in PKGS as the cursor deb declares them (Debian t64
# names); a machine with VS Code or Cursor already satisfies them.
- hosts: all
  vars:
    TYPE: antigravity-ide
    INSTANCE: main
    AGIDE_UPDATER: https://antigravity-ide-auto-updater-974169037036.us-central1.run.app
    # ARCH is not set until the includes resolve base vars, and the feed is
    # needed before them; uname -m is the same source vars_base reads.
    AGIDE_PLATFORM: "{{ {'x86_64': 'linux-x64', 'amd64': 'linux-x64', 'aarch64': 'linux-arm64', 'arm64': 'linux-arm64'}[lookup('pipe', 'uname -m') | trim] }}"
    AGIDE_UPDATE_URL: "{{AGIDE_UPDATER}}/api/update/{{AGIDE_PLATFORM}}/stable/latest"
    # Build id as the release path spells it: .../stable/<version>-<build>/<platform>/<archive>
    AGIDE_BUILD: "{{ (AGIDE_UPDATE.url | urlsplit('path') | split('/'))[-3] }}"
    # The feed spells the archive with a space; the request line cannot.
    AGIDE_URL: "{{ AGIDE_UPDATE.url | regex_replace(' ', '%20') }}"
    AGIDE_STAGED: "{{ AGIDE_URL | urlsplit('path') | basename | regex_replace('[.]tar[.]gz$', '') }}-{{AGIDE_BUILD}}.tar.gz"
    AGIDE_ICON: "{{DIR}}/app/resources/app/resources/linux/code.png"
    GET_URLS:
      - url: "{{AGIDE_URL}}"
        dest: "{{SRC}}/{{AGIDE_STAGED}}"
    ETC_FILES:
      # Data contract for pinning: AGIDE_UPDATE_FILE=<this file> holds a build.
      - name: update.json
        content: "{{ AGIDE_UPDATE | to_nice_json }}"
      - name: antigravity-ide.desktop
        content: |
          [Desktop Entry]
          Name=Antigravity IDE
          Comment=Google Antigravity IDE
          GenericName=Text Editor
          Exec={{GLOBAL_BINS_DIR}}/antigravity-ide %F
          Icon={{AGIDE_ICON}}
          Type=Application
          StartupNotify=false
          StartupWMClass=Antigravity IDE
          Categories=TextEditor;Development;IDE;
          MimeType=x-scheme-handler/antigravity-ide;
          Actions=new-empty-window;
          Keywords=antigravity;ide;editor;google;

          [Desktop Action new-empty-window]
          Name=New Empty Window
          Exec={{GLOBAL_BINS_DIR}}/antigravity-ide --new-window %F
          Icon={{AGIDE_ICON}}
    BINS:
      # Upstream's guarantee is the feed's sha256hash over the archive.
      # Runs every pass so a feed bump lays down the new build; an unchanged
      # build is left as it is.
      - name: install.sh
        run: True
        requires_fs: True
        basedir: src
        content: |
          payload="{{AGIDE_STAGED}}"
          expected="{{AGIDE_UPDATE.sha256hash}}"
          build="{{AGIDE_BUILD}}"
          [ -f "$payload" ] || { echo "install: missing staged payload $DIR/src/$payload" >&2; exit 1; }
          echo "$expected  $payload" | sha256sum -c - || { echo "install: sha256 mismatch on $payload; refusing to install $build" >&2; exit 1; }
          app="$DIR/app-$build"
          if [ ! -x "$app/bin/antigravity-ide" ]; then
            mkdir -p "$app"
            # --strip-components=1 drops the "Antigravity IDE/" wrapper directory.
            # A failed pass removes its own partial tree so the next one starts clean.
            tar -xzf "$payload" -C "$app" --strip-components=1 || { rm -rf "$app"; echo "install: extraction failed for $build" >&2; exit 1; }
            echo "ide: extracted $build -> $app"
          else
            echo "ide: $app already holds $build"
          fi
          # The stable name; -n replaces a symlink that points at a directory.
          ln -sfn "app-$build" "$DIR/app"
      # The launcher ships inside the build; expose it on PATH once installed.
      - link: "{{DIR}}/app/bin/antigravity-ide"
        dest: "antigravity-ide"
        global: True
        delay: postRun
    DESKTOP:
      - desktop_file: etc/antigravity-ide.desktop
    # The desktop subsystem resolves desktop_file under $REPO_DIR, which a
    # tarball deployment does not otherwise have; the deployment stands in.
    REPO_DIR: "{{DIR}}"
    PKGS:
      - ca-certificates
      - libasound2t64
      - libatk-bridge2.0-0t64
      - libatk1.0-0t64
      - libatspi2.0-0t64
      - libcups2t64
      - libcairo2
      - libdbus-1-3
      - libexpat1
      - libgbm1
      - libglib2.0-0t64
      - libgtk-3-0t64
      - libnspr4
      - libnss3
      - libpango-1.0-0
      - libx11-6
      - libxcb1
      - libxcomposite1
      - libxdamage1
      - libxext6
      - libxfixes3
      - libxkbcommon0
      - libxkbfile1
      - libxrandr2
      - libcurl4t64
      - libudev1
      - xdg-utils
    ENV:
      AGIDE_UPDATER: "{{AGIDE_UPDATER}}"
      AGIDE_PLATFORM: "{{AGIDE_PLATFORM}}"
      AGIDE_BUILD: "{{AGIDE_BUILD}}"
      AGIDE_UPDATE_JSON: "{{DIR}}/etc/update.json"
    README: |
      # antigravity-ide

      The Antigravity IDE (standalone) installed from its update feed at
      {{AGIDE_UPDATER}} (download page: https://antigravity.google/download).

      - build: {{AGIDE_BUILD}} (productVersion {{AGIDE_UPDATE.productVersion}}, platform {{AGIDE_PLATFORM}})
      - payload: `{{SRC}}/{{AGIDE_STAGED}}` (data contract:
        `etc/get-urls.json`; `bin/get-urls.sh` re-fetches)
      - feed entry: `etc/update.json`, the one this pass resolved
      - install: `bin/install.sh` — sha256 against the feed, then the build
        extracts to `app-{{AGIDE_BUILD}}` and `app` points at it
      - on PATH: {{GLOBAL_BINS_DIR}}/antigravity-ide -> {{BINS_DIR}}/antigravity-ide
        -> `app/bin/antigravity-ide`
      - desktop: `~/.local/share/applications/antigravity-ide.desktop`
      - shell completions the build ships: `app/resources/completions/`

      Re-run the playbook to track the feed. Builds accumulate (`app-<build>`
      here, staged archives under `{{SRC}}`); prune them deliberately.

      To pin, point at a recorded feed entry (the previous pass's, or any
      saved one) instead of resolving the live feed:

          ansible-playbook -i 'localhost,' -c local antigravity-ide.opt.pb \
            -e AGIDE_UPDATE_FILE={{DIR}}/etc/update.json

      The IDE does not update itself from this layout, so a pin holds until
      the next unpinned pass.
  tasks:
    - name: "antigravity-ide: pin — read a recorded feed entry (-e AGIDE_UPDATE_FILE=...)"
      # Feed JSON is multi-line, which `-e KEY=<text>` cannot carry (extra
      # vars are parsed per line); a pin names the file instead.
      ansible.builtin.set_fact:
        AGIDE_UPDATE: "{{ lookup('file', AGIDE_UPDATE_FILE) | from_json }}"
      when: AGIDE_UPDATE is not defined and AGIDE_UPDATE_FILE is defined
    - name: "antigravity-ide: fetch the live feed (unless pinned)"
      ansible.builtin.uri:
        url: "{{AGIDE_UPDATE_URL}}"
        return_content: true
      register: _agide_feed
      when: AGIDE_UPDATE is not defined
    - name: "antigravity-ide: adopt the fetched feed entry"
      ansible.builtin.set_fact:
        AGIDE_UPDATE: "{{ _agide_feed.content | from_json }}"
      when: AGIDE_UPDATE is not defined
    - name: "antigravity-ide: require a usable feed entry"
      ansible.builtin.assert:
        that:
          - AGIDE_UPDATE.url is defined
          - AGIDE_UPDATE.sha256hash is defined
          - AGIDE_UPDATE.url is match('^https://')
        fail_msg: "feed entry lacks url/sha256hash ({{AGIDE_UPDATE_URL}})"
        quiet: true
    - import_tasks: tasks/compfuzor.includes
