---
- hosts: all
  vars:
    TYPE: openimp
    INSTANCE: git
    REPO: https://github.com/opensensor/openimp
    # aperto is upstream's default branch and the open-stack release line.
    GIT_VERSION: aperto
    README: |
      # openimp-git — OpenIMP checkout (branch aperto)

      OpenIMP is the open replacement for Ingenic's closed `libimp.so`
      (IMP video, encoder, OSD, IVS and audio API). Its public API is the
      vendor IMP API, so camera applications link against it unchanged.
      Together with the open ISP kernel driver
      [opensensor/open-tx-isp](https://github.com/opensensor/open-tx-isp)
      (available through its separate playbook, branch `aperto`) it forms the open camera
      stack for Ingenic T10-T41 SoCs.

      ## Why this matters for the Wuuk Y0510

      The Y0510 runs an Ingenic T31X. T31 is the open stack's reference
      SoC on the `aperto` branch: release status at RC1 v2026.10.11-rc1,
      96.4% of vendor IMP functions done, device-soaked 2h53m without
      errors (upstream README, Status/Completeness tables).

      ## Checkout only

      No build lane is wired here. Upstream cross-builds for MIPS against
      a built thingino-firmware tree (`THINGINO_DIR=... make t31`,
      producing `build/<soc>/libimp.so` + `openimp-tuningd`); that build
      step stays deliberate and is not part of this playbook. The
      checkout is `{{DIR}}/repo`.

      Companion: {{TYPE}} pairs with `open-tx-isp.src.pb` (kernel driver)
      and `thingino-aperto.src.pb` (firmware integration). `openipc.src.pb`
      is a separate firmware investigation, not this stack's integration.
      Releases on `aperto` are tagged and the two repos release together;
      use matching tags when building.

      Sources: [OpenIMP](https://github.com/opensensor/openimp/tree/aperto).
      Workflow: https://github.com/rektide/compfuzor/blob/main/doc/cameras/wuuk-y0510.md
  tasks:
    - import_tasks: tasks/compfuzor.includes
