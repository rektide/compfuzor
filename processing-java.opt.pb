---
# processing-java -- the Processing CLI on PATH, driven by a mise-pinned JDK.
#
# Processing 4.5.x ships as a Compose Desktop distribution: the only CLI
# entry is the app's own main (`processing.app.ProcessingKt`), whose `cli`
# subcommand is the legacy processing-java Commander (headless build/run/
# present/export of sketches). The bundled launcher (bin/Processing + lib/
# runtime) and the resources/jdk copy exist for the IDE; this deployment
# prunes BOTH and runs the CLI with the mise JDK instead (JAVA: True):
#
#   launcher JVM  mise java -cp "dist/lib/app/*" ... ProcessingKt cli "$@"
#   sketch JVM    Platform.getJavaHome(): compose.application.resources.dir
#                 is set but its jdk/ subdir is pruned, so resolution falls
#                 to the running JVM's java.home -- the same mise JDK.
#
# Verified against 4.5.7: --version, cli --sketch --output --force --run all
# work under temurin-25 with lib/runtime and resources/jdk removed. The JVM
# options mirror dist/lib/app/Processing.cfg [JavaOptions] (macOS-only
# -Dsun.java2d.metal dropped).
- hosts: all
  vars:
    TYPE: processing-java
    JAVA: True
    GET_URLS:
      # The 585MB portable zip lands in DIR/src at render; install bin
      # verifies the pinned digest and extracts under dist/.
      - url: "{{PROCESSING_URL}}"
        dest: "{{DIR}}/src/{{PROCESSING_ASSET}}"
    PKGS:
      - unzip
    ENV:
      PROCESSING_DIST: "{{DIR}}/dist"
    BINS:
      # Verify the staged archive against the pinned release digest, then
      # extract under dist/ with the bundled runtimes pruned (mise owns the
      # JVM end to end). Stamp-gated: an unchanged version+digest skips the
      # 730MB extract on re-render. Auto-run: DIR-local only.
      - name: install-processing-java.sh
        deployment_rooted: true
        run: true
        phase: packages
        bypass: [INSTALL, PROCESSING]
        content: |
          set -e
          archive="$DIR/src/{{PROCESSING_ASSET}}"
          dist="$DIR/dist"
          stamp="$dist/.processing-java-stamp"
          if [ ! -f "$archive" ]; then
              echo "install-processing-java: missing $archive" >&2
              echo "install-processing-java: render-time fetch failed; run bin/get-urls.sh to stage it" >&2
              exit 1
          fi
          printf '%s  %s\n' '{{PROCESSING_ASSET_SHA}}' "$archive" | sha256sum --check -
          if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "{{PROCESSING_VERSION}} {{PROCESSING_ASSET_SHA}}" ] && [ -d "$dist/lib/app" ]; then
              echo "install-processing-java: Processing {{PROCESSING_VERSION}} already extracted at $dist"
              exit 0
          fi
          tmp="$(mktemp -d "${dist}.new.XXXXXX")"
          trap 'rm -rf -- "$tmp"' EXIT
          unzip -q -o "$archive" -d "$tmp"
          if [ ! -d "$tmp/Processing/lib/app" ]; then
              echo "install-processing-java: unexpected archive layout (no Processing/lib/app)" >&2
              exit 1
          fi
          # mise owns the JVM: drop the launcher runtime and the bundled
          # sketch JDK so getJavaHome() resolves to the running (mise) JVM.
          rm -rf "$tmp/Processing/lib/runtime" "$tmp/Processing/lib/app/resources/jdk"
          [ ! -d "$dist" ] || mv "$dist" "${dist}.old.$$"
          mv "$tmp/Processing" "$dist"
          rm -rf -- "${dist}.old.$$"
          printf '%s %s\n' "{{PROCESSING_VERSION}}" "{{PROCESSING_ASSET_SHA}}" > "$stamp"
          echo "install-processing-java: Processing {{PROCESSING_VERSION}} at $dist (bundled runtime+jdk pruned; mise java drives)"
          # Smoke: build-mise.sh already installed the pinned JDK in this
          # lane; prove sketch compilation works on it (headless --build)
          # before declaring success.
          mkdir -p "$tmp/smoke/sketch"
          printf 'void setup() { println("processing-java install smoke"); exit(); }\n' > "$tmp/smoke/sketch/sketch.pde"
          "$DIR/bin/processing-java" --sketch="$tmp/smoke/sketch" --output="$tmp/smoke/build" --force --build >/dev/null
      # The product: classic processing-java CLI surface. `mise x --`
      # resolves java from THIS deployment's mise.toml (cwd is DIR per the
      # bin wrapper), independent of the caller's shell activation.
      - name: processing-java
        deployment_rooted: true
        global: true
        content: |
          if ! command -v mise >/dev/null 2>&1; then
              echo "processing-java: mise is required (java is mise-pinned via {{DIR}}/mise.toml; run mise.opt.pb or install mise)" >&2
              exit 1
          fi
          APP="${PROCESSING_DIST:-$DIR/dist}/lib/app"
          # The Commander CLI has no --version; the app's own entry does.
          # Route --version/-v there (NO shift: a bare ProcessingKt launch
          # would open the IDE).
          entry="cli"
          if [ "${1:-}" = "--version" ] || [ "${1:-}" = "-v" ]; then
              entry=""
          fi
          exec mise x -- java \
            -Djpackage.app-version={{PROCESSING_VERSION}} \
            -Dcompose.application.resources.dir="$APP/resources" \
            -Dcompose.application.configure.swing.globals=true \
            --enable-native-access=ALL-UNNAMED \
            -Dprocessing.version={{PROCESSING_VERSION}} \
            -Dprocessing.revision={{PROCESSING_REVISION}} \
            -Dprocessing.contributions.source=https://contributions.processing.org/contribs \
            -Dprocessing.download.page=https://processing.org/download/ \
            -Dprocessing.download.latest=https://processing.org/download/latest.txt \
            -Dprocessing.tutorials=https://processing.org/tutorials/ \
            -Dawt.useSystemAAFontSettings=on \
            --add-opens=java.desktop/sun.awt.X11=ALL-UNNAMED \
            -Dskiko.library.path="$APP" \
            -cp "$APP/*:$APP/resources/modes/java/mode/*" \
            processing.app.ProcessingKt ${entry:+"$entry"} "$@"
      - name: status-processing-java.sh
        basedir: False
        compose: False
        content: |
          status=0
          if [ -d "{{DIR}}/dist/lib/app" ]; then
              echo "processing-java: Processing {{PROCESSING_VERSION}} dist present ({{DIR}}/dist)"
          else
              echo "processing-java: dist missing (run {{DIR}}/bin/install-processing-java.sh)" >&2
              status=1
          fi
          if command -v mise >/dev/null 2>&1; then
              echo "processing-java: $(cd "{{DIR}}" && mise x -- java -version 2>&1 | head -n 1)"
          else
              echo "processing-java: mise missing from PATH; the wrapper will fail" >&2
              status=1
          fi
          exit "$status"
    STATUSES:
      - status-processing-java.sh
    README: |
      # processing-java

      The [Processing](https://processing.org) {{PROCESSING_VERSION}} CLI
      (`processing-java`) on PATH, with its JVM supplied by mise
      (`JAVA: True`; the pin is `java = {{JAVA_VERSION}}` in this
      deployment's `mise.toml`, resolved from JAVA_VERSION — override with
      `-e JAVA_VERSION=temurin-21` and re-render). Classic surface:

          processing-java --sketch=/path/to/sketch --output=/tmp/build --force --run
          processing-java --sketch=... --build      # compile only
          processing-java --help

      Java resolution: the bundled launcher runtime and sketch JDK are
      pruned at install, and the wrapper launches the app's CLI entry
      (`processing.app.ProcessingKt cli`) under `mise x -- java`. Sketch
      compilation and execution use the same mise JDK (Processing's
      `Platform.getJavaHome()` falls through to the running JVM's home when
      the bundled `resources/jdk` is absent). Nothing apt-java is installed.

      Layout: `src/` holds the verified release archive; `dist/` the pruned
      distribution (365MB after pruning; keep it whole — mode jars under
      `dist/lib/app/resources/modes/java/mode` ride the wrapper's
      classpath). `{{GLOBAL_BINS_DIR}}/processing-java` links to
      `bin/processing-java`.

      Bump: edit `vars/processing.yaml` (version, revision, per-arch
      digests from the GitHub release), re-render; the archive refetches
      and `bin/install-processing-java.sh` re-extracts.

      Checks:

          bin/status-processing-java.sh
          processing-java --version
          bin/install-processing-java.sh    # re-verify + re-extract

      Related: `sensel-morph-liberation.src.pb` runs its Processing GUI
      apps through `processing-java` when present (`sensel-processing.sh`).
  tasks:
    - include_defaults:
        file: vars/processing.yaml
    - import_tasks: tasks/compfuzor.includes
