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
      - name: ghidraRun
        global: True
        deployment_rooted: True
        content: |
          exec mise x -- "$(ls -d "$DIR/repo/build/dist/ghidra_*/" | head -1)ghidraRun" "$@"
      - name: analyzeHeadless
        global: True
        deployment_rooted: True
        content: |
          exec mise x -- "$(ls -d "$DIR/repo/build/dist/ghidra_*/" | head -1)support/analyzeHeadless" "$@"
  tasks:
    - import_tasks: tasks/compfuzor.includes
