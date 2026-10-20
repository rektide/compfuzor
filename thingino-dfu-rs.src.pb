---
- hosts: all
  vars:
    TYPE: thingino-dfu-rs
    INSTANCE: main
    REPO: https://github.com/thingino/thingino-dfu-rs
    GIT_VERSION: main
    README: |
      # thingino-dfu-rs sources

      Checkout only: the main branch of
      [thingino/thingino-dfu-rs]({{THINGINO_DFU_REPO}}) lands in
      `repo/`, backed by `~/archive/thingino/thingino-dfu-rs`. Nothing is
      built and no firmware is compiled here — no RUST subsystem is
      declared because no build was requested. For the ready-to-run
      tool, use `thingino-dfu-rs.opt.pb`.

      Upstream's own build recipe, if you later want one (Rust toolchain
      pinned in `rust-toolchain.toml`):

          git config core.hooksPath .githooks
          cargo xtask fetch-loaders     # current loaders from the usbboot release
          cargo build --release         # thingino-dfu and dfu-remote
          cargo xtask package --target linux-x86_64
          cargo xtask web --release     # browser flasher into web/dist

      The web build additionally needs the `wasm32-unknown-unknown`
      target and the `wasm-bindgen` CLI version pinned in `Cargo.lock`.
      A built tree's `target/release/thingino-dfu` expects its own
      loader tree beside it — point the opt deployment's
      `THINGINO_DFU_DIST` at it, or substitute `--spl`/`--uboot`/
      `--firmware-dir` on the command line.
  tasks:
    - include_defaults:
        file: vars/thingino-dfu.yaml
    - import_tasks: tasks/compfuzor.includes
