---
# antigravity-app.opt.pb — install the Antigravity App (hub) from its auto-update feed
#
# The download page's Linux button hands out a bare tar.gz with no checksum.
# The App updates itself through an electron-updater channel file, which for
# Linux x64 publishes the same build as an AppImage and a .deb, each with a
# sha512 and size:
#   GET <AGHUB_UPDATER>/manifest/latest-<arch>-linux.yml
#   -> {version, files: [{url, sha512 (base64), size}], path, sha512}
# This playbook installs the .deb: it is what Google's updater ships for
# Linux x64, it carries the desktop entry, hicolor icon, antigravity://
# handler and runtime dependencies, and it is how code and cursor are
# installed here. Mapping:
#   platform detection  -> AGHUB_ARCH (uname -m) -> x64 | arm64; the feed
#                          publishes a Linux channel file for x64 only
#   feed                -> AGHUB_FEED, resolved once before the includes
#                          from the live channel file, or read from a
#                          recorded one to pin (see README)
#   payload + verify    -> GET_URLS stages the build-stamped .deb in SRC;
#                          bin/install.sh checks sha512 before installing
#   install             -> apt-get install of the staged .deb through sudo
#                          (passwordless); the package owns /opt/Antigravity,
#                          /usr/bin/antigravity and its desktop entry
# The package's postinst also registers an update-alternatives launcher and,
# where AppArmor is enabled, installs the bundled profile (as the code and
# cursor packages do here). The App keeps updating itself (electron-updater);
# re-running the playbook reconciles it to the feed's build.
- hosts: all
  vars:
    TYPE: antigravity-app
    INSTANCE: main
    AGHUB_UPDATER: https://antigravity-hub-auto-updater-974169037036.us-central1.run.app
    # ARCH is not set until the includes resolve base vars, and the feed is
    # needed before them; uname -m is the same source vars_base reads.
    AGHUB_ARCH: "{{ {'x86_64': 'x64', 'amd64': 'x64', 'aarch64': 'arm64', 'arm64': 'arm64'}[lookup('pipe', 'uname -m') | trim] }}"
    AGHUB_FEED_URL: "{{AGHUB_UPDATER}}/manifest/latest-{{AGHUB_ARCH}}-linux.yml"
    # `search`, not `match`: match anchors at the start of the URL.
    AGHUB_DEBS: "{{ AGHUB_FEED.files | default([]) | selectattr('url', 'defined') | selectattr('url', 'search', '[.]deb$') | list }}"
    AGHUB_DEB: "{{ AGHUB_DEBS | first }}"
    # Build id as the release path spells it: .../antigravity-hub/<version>-<build>/<platform>/<artifact>
    AGHUB_BUILD: "{{ (AGHUB_DEB.url | urlsplit('path') | split('/'))[-3] }}"
    AGHUB_STAGED: "{{ AGHUB_DEB.url | urlsplit('path') | basename | regex_replace('[.]deb$', '') }}-{{AGHUB_BUILD}}.deb"
    # The copy of the channel file this deployment records (a pin input).
    AGHUB_FEED_YAML: "{{DIR}}/etc/{{AGHUB_FEED_URL | urlsplit('path') | basename}}"
    GET_URLS:
      - url: "{{AGHUB_DEB.url}}"
        dest: "{{SRC}}/{{AGHUB_STAGED}}"
    ETC_FILES:
      # Data contract for pinning: AGHUB_FEED_FILE=<this file> holds a build.
      - name: "{{AGHUB_FEED_YAML | basename}}"
        content: "{{ AGHUB_FEED | to_nice_yaml }}"
    BINS:
      # Upstream's guarantee is the channel file's sha512 over the artifact.
      # Runs every pass so a feed bump installs the new build; an unchanged
      # build is a no-op for apt.
      - name: install.sh
        run: True
        requires_fs: True
        basedir: src
        content: |
          payload="{{AGHUB_STAGED}}"
          # electron-updater publishes sha512 as base64; sha512sum wants hex.
          expected="$(printf '%s' '{{AGHUB_DEB.sha512}}' | base64 -d | od -An -v -tx1 | tr -d ' \n')"
          [ -f "$payload" ] || { echo "install: missing staged payload $DIR/src/$payload" >&2; exit 1; }
          echo "$expected  $payload" | sha512sum -c - || { echo "install: sha512 mismatch on $payload; refusing to install {{AGHUB_BUILD}}" >&2; exit 1; }
          sudo -n env DEBIAN_FRONTEND=noninteractive apt-get install -y "$DIR/src/$payload"
    ENV:
      AGHUB_UPDATER: "{{AGHUB_UPDATER}}"
      AGHUB_ARCH: "{{AGHUB_ARCH}}"
      AGHUB_VERSION: "{{AGHUB_FEED.version}}"
      AGHUB_BUILD: "{{AGHUB_BUILD}}"
      AGHUB_FEED_YAML: "{{AGHUB_FEED_YAML}}"
    README: |
      # antigravity-app

      The Antigravity App installed as the Debian package Google's auto-updater
      publishes for Linux x64, from the channel file at {{AGHUB_UPDATER}}
      (download page: https://antigravity.google/download).

      - build: {{AGHUB_BUILD}} (platform {{AGHUB_ARCH}}, package `antigravity`)
      - payload: `{{SRC}}/{{AGHUB_STAGED}}` (data contract:
        `etc/get-urls.json`; `bin/get-urls.sh` re-fetches)
      - feed: `{{AGHUB_FEED_YAML}}`, the channel file this pass resolved
      - install: `bin/install.sh` — sha512 against the feed, then
        `apt-get install` of the staged package (through sudo)
      - the package owns `/opt/Antigravity`, `/usr/bin/antigravity` and
        `/usr/share/applications/antigravity.desktop`

      Re-run the playbook to track the feed. Staged packages accumulate per
      build under `{{SRC}}`; prune them deliberately.

      To pin, point at a recorded channel file (the previous pass's, or any
      saved one) instead of resolving the live feed:

          ansible-playbook -i 'localhost,' -c local antigravity-app.opt.pb \
            -e AGHUB_FEED_FILE={{AGHUB_FEED_YAML}}

      apt installs a pin only if it is not older than the installed package;
      downgrade with `sudo apt remove antigravity` and re-run. The App also
      updates itself between passes (electron-updater).
  tasks:
    - name: "antigravity-app: pin — read a recorded channel file (-e AGHUB_FEED_FILE=...)"
      # A channel file is multi-line YAML, which `-e KEY=<text>` cannot carry
      # (extra vars are parsed per line); a pin names the file instead.
      ansible.builtin.set_fact:
        AGHUB_FEED: "{{ lookup('file', AGHUB_FEED_FILE) | from_yaml }}"
      when: AGHUB_FEED is not defined and AGHUB_FEED_FILE is defined
    - name: "antigravity-app: fetch the live channel file (unless pinned)"
      ansible.builtin.uri:
        url: "{{AGHUB_FEED_URL}}"
        return_content: true
      register: _agh_hub_feed
      when: AGHUB_FEED is not defined
    - name: "antigravity-app: adopt the fetched channel file"
      ansible.builtin.set_fact:
        AGHUB_FEED: "{{ _agh_hub_feed.content | from_yaml }}"
      when: AGHUB_FEED is not defined
    - name: "antigravity-app: require a .deb with a checksum in the channel file"
      ansible.builtin.assert:
        that:
          - AGHUB_DEBS | length > 0
          - AGHUB_DEB.sha512 is defined
          - AGHUB_DEB.url is match('^https://')
        fail_msg: "no .deb with sha512 in {{AGHUB_FEED_URL}} (the feed publishes Linux x64 only)"
        quiet: true
    - import_tasks: tasks/compfuzor.includes
