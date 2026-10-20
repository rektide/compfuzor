---
- hosts: all
  vars:
    TYPE: openipc
    INSTANCE: git
    REPO: https://github.com/OpenIPC/firmware
    # master is upstream's default branch.
    GIT_VERSION: master
    README: |
      # openipc-git — OpenIPC firmware checkout (branch master)

      OpenIPC is the community alternative IP-camera firmware: a
      buildroot-external tree covering many SoC vendors, including
      Ingenic under `br-ext-chip-ingenic`. Checkout only — image
      building and flashing stay deliberate and are not wired here.

      ## Ingenic T31 (T31X) support in master

      The Y0510's T31X rides OpenIPC's `t31` family lane
      (`BR2_OPENIPC_SOC_FAMILY="t31"`): `t31_lite_defconfig`,
      `t31_ultimate_defconfig` and `t31glibc_lite_defconfig` in
      `br-ext-chip-ingenic/configs/`; vendor kernel from
      github.com/openipc/linux branch `ingenic-t31` (Linux 3.10.14);
      Ingenic modules (ISP, sensors, sinfo, avpu, audio) obtained by
      the `ingenic-opensdk` package from github.com/openipc/openingenic
      with `SOC=t31`.

      ## Sensor evidence (SC4336P / SC401AI) — honest status

      - **SC4336**: included in the default T31 build. Sensor driver
        `kernel/sensors/t31/sc4336/` in openingenic, included by the
        default t31 Kbuild (`sensor_sc4336_t31.ko`); ISP params
        `sc4336-t31.bin` and descriptor `sc4336.yaml` (i2c 0x30,
        2560x1440) in `general/package/ingenic-osdrv-t31/files/sensor/`.
        Sources name plain `sc4336`; exact SC4336P variant-ID match is
        unverified here.
      - **SC401AI**: present but not first-class on T31. Driver
        `kernel/sensors/t31/sc401ai/` exists (`sensor_sc401ai_t31.ko`)
        but is NOT in the default t31 Kbuild — it needs the per-sensor
        build path (`OPENIPC_SNS_MODEL=sc401ai`, which
        `ingenic-opensdk` forwards as `SNS=`). An ISP params bin
        `sc401ai-t31.bin` exists, but there is no `sc401ai.yaml`
        descriptor for t31.
      - The Y0510's fitted sensor is unknown on our unit; the sensor
        choice can be gated once identified. No sensor is committed
        here.

      ## Wireless (SSV6158) evidence

      The `ssv615x-openipc` package builds github.com/openipc/ssv6x5x
      branch `ssv615x` into `ssv6155.ko` (SSV6006-family core, SDIO and
      USB support compiled in); the T31 wireless overlay already ships
      an `ssv6155` device profile (iFlytek) in
      `general/overlay/etc/wireless/usb`. This is a candidate for
      investigating the Y0510's SSV6158, not verified Wi-Fi support:
      its exact SDIO ID, board wiring and driver compatibility were
      not established here.

      ## No ready-to-flash Y0510 image verified here

      This inspection did not establish a published Wuuk Y0510 image,
      and this checkout does not create one. Building an image would mean picking a t31
      defconfig plus `OPENIPC_SNS_MODEL`, wiring the ssv615x driver and
      board bring-up (GPIO, IR, motor) — none of that is claimed done
      here. See also `openimp.src.pb` / `open-tx-isp.src.pb` for the
      Thingino Aperto open-stack alternative (separate playbooks).

      Sources: https://github.com/OpenIPC/firmware/tree/master
      and https://github.com/OpenIPC/openingenic/tree/master/kernel/sensors/t31
      Workflow: https://github.com/rektide/compfuzor/blob/main/doc/cameras/wuuk-y0510.md
  tasks:
    - import_tasks: tasks/compfuzor.includes
