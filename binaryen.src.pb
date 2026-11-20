---
- hosts: all
  vars:
    REPO: https://github.com/WebAssembly/binaryen
    GIT_VERSION: main
    CMAKE: true
    CMAKE_ARGS: -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTS=OFF -DENABLE_WERROR=OFF
    CMAKE_INSTALL: "--prefix {{ GLOBAL_BINS_DIR | dirname }}"
    PKGS: [build-essential]
  tasks:
    - import_tasks: tasks/compfuzor.includes
