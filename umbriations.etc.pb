---
# Native command declaration only; the application is installed separately.
- hosts: all
  vars:
    TYPE: umbriations
    NAME: umbriations
    USERMODE: true
    PREFIX_DIR: "{{ ansible_env.XDG_DATA_HOME | default(ansible_env.HOME ~ '/.local/share', true) }}/compfuzor/etc"
    ETC: "{{ DIR }}"
    ACTION_AUDIENCES: {default: user, available: [user]}
    KEYBINDING_PRODUCER: umbriations
    KEYBINDING_ACTIONS:
      umbriations-popup-toggle:
        exec: [umbriations, popup, toggle]
    # On both desktops Mod+O already toggles the compositor overview.
    # Keep the named action, but do not deliver anything to receivers until
    # another chord is approved and the application is installed.
    KEYBINDING_TARGETS: []
  tasks:
    - import_tasks: tasks/compfuzor.includes
