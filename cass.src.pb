---
- hosts: all
  vars:
    REPO: https://github.com/Dicklesworthstone/coding_agent_session_search
    RUST: True
    RUST_BIN: cass
    RUST_COPY: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
