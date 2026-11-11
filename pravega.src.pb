---
- hosts: all
  vars:
    TYPE: pravega
    INSTANCE: git
    REPO: https://github.com/pravega/pravega
    BINS:
    - name: build.sh
      exec: ./gradlew distribution
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "src"
