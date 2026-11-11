---
# Run from the compfuzor root. Only stages inert CF_ENV_DEMO, never installs it:
# ansible-playbook -i 'localhost,' -c local environment-d-demo.etc.pb
# Contract: doc/environment/README.md
- hosts: all
  vars:
    TYPE: environment-d-demo
    NAME: environment-d-demo
    type: etc
    USERMODE: true
    DIR: "{{ (playbook_dir ~ '/.test-agent/environment-d/environment-d-demo') | realpath }}"
    ETC: "{{ DIR }}/etc"
    ETCS_DIR: "{{ DIR }}/etc"
    ENVIRONMENT_D:
      60-compfuzor-demo.conf:
        env:
          CF_ENV_DEMO: "${HOME}/compfuzor-demo"
    PKGS_BYPASS: true
    APT_BYPASS: true
    MODULES_BYPASS: true
    SYSTEMD_INSTALL_BYPASS: true
    SYSTEMD_THUNK_BYPASS: true
    BINS_RUN_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    LINKS_BYPASS: true
  tasks:
    - import_tasks: tasks/compfuzor.includes
