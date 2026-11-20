---
# Jco's npm release includes the built CLI and component tooling. Use it
# rather than building the Rust/TypeScript workspace to install one command.
- hosts: all
  vars:
    INSTANCE: npm
    NPM: '@bytecodealliance/jco@1.42.0'
  tasks:
    - import_tasks: tasks/compfuzor.includes
