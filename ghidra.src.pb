---
- hosts: all
  vars:
    REPO: https://github.com/NationalSecurityAgency/ghidra
    # JAVA lane: build-mise.sh pins temurin-26 into the repo (via JAVA_VERSION)
    # and build-java.sh exports the pinned JAVA_HOME for the gradle wrapper.
    # The body is two invocations by design: fetchDependencies' init script
    # must complete its dependency downloads before assembleAll renders the
    # distribution. Post-build pruning keeps only the newest dist dir and
    # drops the zip (the dir is what ghidraRun/analyzeHeadless exec into).
    JAVA: True
    JAVA_BUILD_COMMAND: |
      ./gradlew -I gradle/support/fetchDependencies.gradle
      ./gradlew assembleAll -x ip
      cd build/dist
      latest=$(ls -d ghidra_*/ 2>/dev/null | sort | tail -1)
      for d in ghidra_*/; do [ "$d" != "$latest" ] && rm -rf "$d"; done
      rm -f *.zip
    BINS:
      # Dist discovery: the glob must stay OUTSIDE quotes (a quoted glob
      # never expands, and nullglob turns the miss silent), and a missing
      # dist fails loud instead of exec'ing a relative path.
      - name: ghidraRun
        global: True
        deployment_rooted: True
        content: |
          dist="$(echo "$DIR"/repo/build/dist/ghidra_*/)"
          [ -d "$dist" ] || { echo "ghidraRun: no single ghidra_* dist in $DIR/repo/build/dist (run bin/build.sh)" >&2; exit 1; }
          exec mise x -- "${dist}ghidraRun" "$@"
      - name: analyzeHeadless
        global: True
        deployment_rooted: True
        content: |
          dist="$(echo "$DIR"/repo/build/dist/ghidra_*/)"
          [ -d "$dist" ] || { echo "analyzeHeadless: no single ghidra_* dist in $DIR/repo/build/dist (run bin/build.sh)" >&2; exit 1; }
          exec mise x -- "${dist}support/analyzeHeadless" "$@"
  tasks:
    - import_tasks: tasks/compfuzor.includes
