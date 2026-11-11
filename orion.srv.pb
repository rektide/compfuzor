---
- hosts: all
  become: True
  gather_facts: false
  handlers:
  - include_tasks: handlers.yml
  vars:
    TYPE: orion
    INSTANCE: main
    srv:
      host: 0.0.0.0
      port: 4303
      user: "{{USER}}"
    REPO: git://git.eclipse.org/gitroot/orion/org.eclipse.orion.client.git
    #npm_opts: --node-dir=/usr/src/node
  vars_files:
  - vars/common.vars
  - vars/srv.vars
  tasks:
  - include_tasks: tasks/cfvar_includes.tasks
  - shell: echo hello from {{NAME}}
  - include_tasks: tasks/srv.user.tasks
  - include_tasks: tasks/systemd.service.tasks
  - include_tasks: tasks/npm.prepare.tasks
    vars:
      subdir: "modules/orionode"
  - shell: chdir={{DIR}} chown {{USER}} . -R
  - include_tasks: tasks/systemd.thunk.tasks
    vars:
      service: "{{NAME}}"
    only_if: ${has_service.changed}
