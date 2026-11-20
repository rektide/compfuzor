---
# Install the official prebuilt Clang/LLD, sysroots, and component linker.
# The source build in wasi-sdk.src.pb is a separate deployment.
- hosts: all
  vars:
    WASI_SDK_RELEASE: '34'
    WASI_SDK_VERSION: "{{ WASI_SDK_RELEASE }}.0"
    INSTANCE: "{{ WASI_SDK_VERSION }}"
    WASI_SDK_ASSETS:
      x86_64:
        arch: x86_64
        sha256: b761e3a0721dbae9c09a0059e5fdb2bf917d1b4a8a7b430fb3b5aafb0984b2c4
      aarch64:
        arch: arm64
        sha256: f7e243dff54d60bcc576e94d6166b69f410f2500ae4a9ceef34315be10e77971
      riscv64:
        arch: riscv64
        sha256: 71417f267b3a2015780b10045707eecec9fef6d064d2f79e82ad0618f9e4eac5
    WASI_SDK_ASSET: "{{ WASI_SDK_ASSETS[ansible_facts['architecture']] }}"
    WASI_SDK_ARCHIVE: "wasi-sdk-{{ WASI_SDK_VERSION }}-{{ WASI_SDK_ASSET.arch }}-linux.tar.gz"
    WASI_SDK_RECEIPT: "{{ DIR }}/downloads/{{ WASI_SDK_ASSET.sha256 }}.unpacked"
    DIRMODE: '0755'
    DIRS: [downloads]
    README: |
      # WASI SDK {{ WASI_SDK_VERSION }}

      This is the upstream prebuilt C/C++ toolchain, installed at `{{ DIR }}`.
      It does not rebuild LLVM or replace the system compiler.

      ```sh
      export WASI_SDK_PATH={{ DIR | quote }}
      "$WASI_SDK_PATH/bin/clang" --target=wasm32-wasip2 hello.c -o hello.wasm
      wasmtime run hello.wasm
      ```

      Use `wasm32-wasip1` for a Preview 1 module or `wasm32-wasip3` for
      a Preview 3 component. The SDK includes matching sysroots and
      `wasm-component-ld`; no global compiler symlinks are installed.
  pre_tasks:
    - name: Check that upstream ships a WASI SDK archive for this host
      ansible.builtin.assert:
        that:
          - ansible_facts['system'] == 'Linux'
          - ansible_facts['architecture'] in WASI_SDK_ASSETS
        fail_msg: WASI SDK 34 is packaged here for Linux x86_64, aarch64, and riscv64.
  tasks:
    - import_tasks: tasks/compfuzor.includes

    - name: Install the pinned WASI SDK release
      when: FS_BYPASS is deffalsy and DIR_BYPASS is deffalsy
      become: "{{ (DIR | become_calc).become }}"
      block:
        - name: Download and verify the upstream SDK archive
          ansible.builtin.get_url:
            url: "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-{{ WASI_SDK_RELEASE }}/{{ WASI_SDK_ARCHIVE }}"
            dest: "{{ DIR }}/downloads/{{ WASI_SDK_ARCHIVE }}"
            checksum: "sha256:{{ WASI_SDK_ASSET.sha256 }}"
            mode: '0644'
            timeout: 120

        - name: Unpack the SDK without its outer archive directory
          ansible.builtin.unarchive:
            src: "{{ DIR }}/downloads/{{ WASI_SDK_ARCHIVE }}"
            dest: "{{ DIR }}"
            remote_src: true
            extra_opts: [--strip-components=1, --no-same-owner]
            creates: "{{ WASI_SDK_RECEIPT }}"

        # Do not re-extract on every run. Only mark successful extractions.
        - name: Record successful SDK extraction
          ansible.builtin.copy:
            content: "{{ WASI_SDK_ARCHIVE }}\n"
            dest: "{{ WASI_SDK_RECEIPT }}"
            mode: '0644'
