---
- hosts: all
  vars:
    REPO: https://github.com/starship/starship
    RUST: True
    RUST_COPY: dated
  tasks:
    - import_tasks: tasks/compfuzor.includes
