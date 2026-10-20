---
- hosts: all
  vars:
    TYPE: wuuk-y0510
    NAME: wuuk-y0510
    # Override for a toolkit installed elsewhere, including a user-mode install.
    WUUK_DFU_BIN: "{{OPTS_DIR}}/thingino-dfu-rs/bin/thingino-dfu"
    PKGS:
      - curl
    DIRS:
      - images
    BINS:
      # Deliberately not build/install actions, and never auto-run.
      - name: prepare-image.sh
        deployment_rooted: True
        basedir: False
        src: prepare-image.sh
      - name: backup.sh
        deployment_rooted: True
        basedir: False
        src: backup.sh
      - name: flash.sh
        deployment_rooted: True
        basedir: False
        src: flash.sh
    README: |
      # Wuuk Y0510 — Thingino Aperto via thingino-dfu-rs

      T31X, 128 MiB RAM, 16 MiB NOR, SSV6158. Sensor is deliberately
      unselected: confirm `sc401ai` or `sc4336p` from stock logs/board markings.
      USB SoC detection does not identify the image sensor.

      First install `thingino-dfu-rs.opt.pb`; `{{WUUK_DFU_BIN}} -l` lists devices.
      Enter USB boot mode using the camera's hardware procedure and a data cable.
      Set `WUUK_DFU_DEVICE` to the device index (default 0); disconnect other cameras.

      All camera operations below are MANUAL. This playbook only creates helpers.

          bin/backup.sh /absolute/private/path/stock-wuuk.bin
          bin/prepare-image.sh sc401ai /absolute/path/aperto-full-image.bin SHA256
          bin/flash.sh sc401ai /absolute/private/path/stock-wuuk.bin --confirm-wuuk-y0510

      `prepare-image.sh` also accepts an HTTPS URL, requires an explicit SHA-256,
      and stages exactly one sensor-specific 16 MiB full image. Supply an Aperto
      image whose source/profile you verified; checksums cannot prove its branch
      or hardware compatibility. There is no fallback to stable/master/ciao.
      Change the sensor argument in BOTH preparation and flashing for SC4336P.

      Backups are private, must be 16 MiB, and receive a SHA-256 sidecar. Flashing
      requires an intact backup plus its sidecar and verifies the staged image
      before writing, then asks DFU to read back and verify. It does not reboot
      automatically. An existing backup is never overwritten. Keep it off-device;
      it may include credentials, calibration, MAC addresses and device keys.

      `WUUK_DFU_BIN` and `WUUK_DFU_DEVICE` can also be overridden at helper runtime.
      The helper cannot prove that a backup belongs to the currently attached camera.
      No SD card is prepared, and nothing is renamed to `v4_all.bin` automatically.

      See [workflow and sources](https://github.com/rektide/compfuzor/blob/main/doc/cameras/wuuk-y0510.md).
  tasks:
    - import_tasks: tasks/compfuzor.includes
