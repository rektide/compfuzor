---
# Umbriations desktop shortcut; the application is installed separately.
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
        # Session launchers need not inherit the interactive shell's PATH.
        # Prefer the user-installed app and its journal reader on both desktops.
        script:
          shell: /bin/sh
          body: 'export PATH="$HOME/.local/bin:$PATH"; exec umbriations popup toggle'
        # Current Umbriel releases accept `spawn <command>`, not the
        # older `spawn:<command>` spelling emitted by Compfuzor's adapter.
        umbriel:
          native: 'spawn PATH="$HOME/.local/bin:$PATH" umbriations popup toggle'
    KEYBINDING_TARGETS: [umbriel, niri]
    KEYBINDINGS:
      umbriations-popup-toggle:
        action: umbriations-popup-toggle
        keys: [Super+A]
        title: Toggle Umbriations activity history
        options: {repeat: false}
  tasks:
    - import_tasks: tasks/compfuzor.includes
