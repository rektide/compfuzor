---
- hosts: all
  vars:
    TYPE: ghidrassist-mcp
    INSTANCE: git
    REPO: https://github.com/symgraph/GhidrAssistMCP
    # JAVA lane: mise supplies the JDK (temurin-26 house pin) and gradle
    # (this project ships no wrapper); build-java.sh auto-detects
    # build.gradle and runs the buildExtension task. GHIDRA_INSTALL_DIR
    # must point at a Ghidra INSTALLATION (the built distribution dir, not
    # the deployment root) -- the ghidra.src.pb deployment keeps exactly
    # one version-suffixed dist dir, resolved at env-source time via the
    # absolute glob (env.export is sourced, so $( ) runs then; cwd cannot
    # matter). Re-render ghidra.src.pb first if its dist is missing.
    JAVA: True
    MISE_VERSIONS:
      gradle: "9"
    JAVA_GRADLE_TASKS: buildExtension
    JAVA_GRADLE_ARGS: -PGHIDRA_INSTALL_DIR=$(echo /usr/local/src/ghidra-git/repo/build/dist/ghidra_*/)
    BINS:
      # Installs the built extension into the invoking user's Ghidra
      # settings (gradle's installExtension). gradle resolves through the
      # repo-linked mise pin, which also supplies its JDK.
      - name: install-user.sh
        basedir: repo
        content: |
          gradle ${JAVA_GRADLE_ARGS:-} installExtension
  tasks:
    - import_tasks: tasks/compfuzor.includes
