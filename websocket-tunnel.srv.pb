---
- hosts: all
  become: True
  vars:
    TYPE: websocket-tunnel
    INSTANCE: main
    srv:
      host: localhost
      port: 447
      user: "{{USER}}"
    REPO: https://github.com/rektide/websocket-tunnel.git
    npm_opts: --node-dir=/usr/src/node
    LOG_DIRS:
    - .
  vars_files:
  - vars/common.vars
  - vars/srv.vars
  gather_facts: false
  handlers:
  - include_tasks: handlers.yml
  tasks:
  - include_tasks: tasks/cfvar_includes.tasks
  - include_tasks: tasks/srv.user.tasks
    vars:
      user: "{{USER}}"
      home: "{{DIR}}"
  - include_tasks: tasks/npm.prepare.tasks
  - shell: chdir={{DIR}} chown {{USER}} . -R
  - include_tasks: tasks/systemd.thunk.tasks
    vars:
      service: "{{NAME}}"
    only_if: ${has_service.changed}
