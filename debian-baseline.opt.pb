---
# Narrow Debian host baseline for the gen2 mise/zim cutover and deployed
# Compfuzor, not the
# much broader BASE/WORKSTATION sets. See doc/debian-baseline.md before use.
# Non-PKGS gates: a working mise executable; deployed block-in-file standalone;
# a Node executable with native TypeScript support (Node >=24.11 for these
# scripts, and check the feature, not just the version); Zim's fetched manager
# and modules; and, for provisioning, Ansible/controller Python and network
# access. Building block-in-file additionally needs its source and pnpm.
# envdefault.src.pb supplies the optional envdefault helper that preserves
# caller overrides when generated scripts load their deployment environment.
# Installing nodejs does not guarantee any of these, or select PATH under sudo.
- hosts: all
  vars:
    TYPE: debian-baseline
    INSTANCE: main
    PKGS:
      - bash
      - zsh
      - git
      - curl
      - ca-certificates
      - jq
      - nodejs
      - bat
      - eza
      - fzf
      - zoxide
      - ripgrep
  tasks:
    - import_tasks: tasks/compfuzor.includes
