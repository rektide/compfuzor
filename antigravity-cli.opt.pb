---
# antigravity-cli.opt.pb — install the Antigravity CLI (`agy`) from its release feed
#
# Compfuzor-native replacement for
# `curl -fsSL https://antigravity.google/cli/install.sh | bash`.
# The upstream installer: detects the platform (linux_amd64 | linux_arm64 |
# linux_<arch>_musl), reads manifests/<platform>.json (version, url, sha512)
# from the auto-updater service, downloads the payload (a tar.gz holding one
# flat `antigravity` binary), verifies sha512, installs it 0755 as `agy` in
# ~/.local/bin, then runs `agy install`. Mapping:
#   platform detection  -> AGYCLI_PLATFORM (uname -m) -> linux_amd64 /
#                          linux_arm64; glibc only, -e AGYCLI_PLATFORM=
#                          linux_amd64_musl selects the musl build
#   manifest            -> AGY_MANIFEST, resolved once before the includes
#                          from the live feed, or read from a recorded
#                          manifest file to pin (see README)
#   payload + verify    -> GET_URLS stages the build-stamped tarball in SRC
#                          (a new build never aliases an older staged file);
#                          bin/install.sh checks sha512 before anything is
#                          installed
#   PATH install        -> payload extracted to DIR/bin/agy, linked into
#                          GLOBAL_BINS_DIR with delay: postRun, so nothing
#                          goes on PATH unverified
#   `agy install`       -> not run: it only appends PATH to shell profiles
#                          (and purges `agy` aliases); PATH comes from
#                          GLOBAL_BINS_DIR and profiles are not this
#                          deployment's to edit
# The CLI's own background updater can replace DIR/bin/agy in place (the
# deployment is user-owned), so `agy` may run ahead of the last play until
# the next pass reconciles it to the manifest's build. Re-running tracks the
# feed: a new upstream build changes the GET_URLS url and dest, get_url
# fetches it, and install.sh swaps the binary when it differs.
- hosts: all
  vars:
    TYPE: antigravity-cli
    INSTANCE: main
    AGYCLI_BASE_URL: https://antigravity-cli-auto-updater-974169037036.us-central1.run.app
    # ARCH is not set until the includes resolve base vars, and the manifest
    # is needed before them; uname -m is the same source vars_base reads.
    AGYCLI_PLATFORM: "{{ {'x86_64': 'linux_amd64', 'amd64': 'linux_amd64', 'aarch64': 'linux_arm64', 'arm64': 'linux_arm64'}[lookup('pipe', 'uname -m') | trim] }}"
    AGYCLI_MANIFEST_URL: "{{AGYCLI_BASE_URL}}/manifests/{{AGYCLI_PLATFORM}}.json"
    # Build id as the release path spells it: .../<version>-<build>/<os-arch>/<payload>
    AGYCLI_BUILD: "{{ (AGY_MANIFEST.url | urlsplit('path') | split('/'))[-3] }}"
    AGYCLI_PAYLOAD: "{{ AGY_MANIFEST.url | urlsplit('path') | basename }}"
    AGYCLI_STAGED: "{{ AGYCLI_PAYLOAD | regex_replace('[.]tar[.]gz$', '') }}-{{AGYCLI_BUILD}}.tar.gz"
    GET_URLS:
      - url: "{{AGY_MANIFEST.url}}"
        dest: "{{SRC}}/{{AGYCLI_STAGED}}"
    ETC_FILES:
      # Data contract for pinning: AGY_MANIFEST_FILE=<this file> holds a build.
      - name: manifest.json
        content: "{{ AGY_MANIFEST | to_nice_json }}"
    BINS:
      # Upstream's guarantee is the manifest's sha512 over the payload tar.gz.
      # Runs every pass so a feed bump re-installs; an unchanged build is a
      # cmp no-op.
      - name: install.sh
        run: True
        requires_fs: True
        basedir: src
        content: |
          payload="{{AGYCLI_STAGED}}"
          expected="{{AGY_MANIFEST.sha512}}"
          [ -f "$payload" ] || { echo "install: missing staged payload $DIR/src/$payload" >&2; exit 1; }
          echo "$expected  $payload" | sha512sum -c - || { echo "install: sha512 mismatch on $payload; refusing to install {{AGYCLI_BUILD}}" >&2; exit 1; }
          tmp="$DIR/bin/.agy.new"
          # The archive holds one member named `antigravity` (the upstream
          # installer's assumption too); anything else fails loudly here.
          tar -xzf "$payload" -O antigravity > "$tmp" || { rm -f "$tmp"; echo "install: no 'antigravity' member in $payload" >&2; exit 1; }
          chmod 0755 "$tmp"
          if [ -f "$DIR/bin/agy" ] && cmp -s "$tmp" "$DIR/bin/agy"; then
            rm -f "$tmp"
            echo "agy: $DIR/bin/agy already matches {{AGYCLI_BUILD}}"
          else
            mv -f "$tmp" "$DIR/bin/agy"
            echo "agy: installed {{AGYCLI_BUILD}} -> $DIR/bin/agy"
          fi
      # The payload is already in DIR/bin; expose it on PATH once verified.
      - name: agy
        global: True
        src: False
        delay: postRun
    ENV:
      AGYCLI_BASE_URL: "{{AGYCLI_BASE_URL}}"
      AGYCLI_PLATFORM: "{{AGYCLI_PLATFORM}}"
      AGYCLI_VERSION: "{{AGY_MANIFEST.version}}"
      AGYCLI_BUILD: "{{AGYCLI_BUILD}}"
      AGYCLI_MANIFEST_JSON: "{{DIR}}/etc/manifest.json"
    README: |
      # antigravity-cli

      The Antigravity CLI (`agy`) installed from the release feed at
      {{AGYCLI_BASE_URL}} (upstream installer:
      https://antigravity.google/cli/install.sh).

      - version: {{AGY_MANIFEST.version}} (build {{AGYCLI_BUILD}}, platform {{AGYCLI_PLATFORM}})
      - payload: `{{SRC}}/{{AGYCLI_STAGED}}` (data contract:
        `etc/get-urls.json`; `bin/get-urls.sh` re-fetches)
      - manifest: `etc/manifest.json`, the one this pass resolved
      - install: `bin/install.sh` — the deployment's install entry point:
        sha512 against the manifest, then the `antigravity` member lands as
        `bin/agy` (0755)
      - on PATH: {{GLOBAL_BINS_DIR}}/agy -> {{BINS_DIR}}/agy

      Re-run the playbook to track the feed. Staged payloads accumulate per
      build under `{{SRC}}`; prune them deliberately.

      To pin, point at a recorded manifest (the previous pass's, or any
      saved one) instead of resolving the live feed:

          ansible-playbook -i 'localhost,' -c local antigravity-cli.opt.pb \
            -e AGY_MANIFEST_FILE={{DIR}}/etc/manifest.json

      A pin holds only for that pass: the CLI's own background updater
      replaces `bin/agy` in place, so a pinned binary moves forward again on
      its own.

      `agy install` is deliberately not run (see the playbook header).
  tasks:
    - name: "antigravity-cli: pin — read a recorded manifest (-e AGY_MANIFEST_FILE=...)"
      # A manifest is multi-line JSON, which `-e KEY=<text>` cannot carry
      # (extra vars are parsed per line); a pin names the file instead.
      ansible.builtin.set_fact:
        AGY_MANIFEST: "{{ lookup('file', AGY_MANIFEST_FILE) | from_json }}"
      when: AGY_MANIFEST is not defined and AGY_MANIFEST_FILE is defined
    - name: "antigravity-cli: fetch the live release manifest (unless pinned)"
      ansible.builtin.uri:
        url: "{{AGYCLI_MANIFEST_URL}}"
        return_content: true
      register: _agycli_manifest_fetch
      when: AGY_MANIFEST is not defined
    - name: "antigravity-cli: adopt the fetched manifest"
      ansible.builtin.set_fact:
        AGY_MANIFEST: "{{ _agycli_manifest_fetch.content | from_json }}"
      when: AGY_MANIFEST is not defined
    - name: "antigravity-cli: require a usable manifest"
      ansible.builtin.assert:
        that:
          - AGY_MANIFEST.version is defined
          - AGY_MANIFEST.url is defined
          - AGY_MANIFEST.sha512 is defined
        fail_msg: "manifest lacks version/url/sha512 ({{AGYCLI_MANIFEST_URL}})"
        quiet: true
    - import_tasks: tasks/compfuzor.includes
