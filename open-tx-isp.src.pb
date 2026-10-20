---
- hosts: all
  vars:
    TYPE: open-tx-isp
    INSTANCE: git
    REPO: https://github.com/opensensor/open-tx-isp
    # aperto is upstream's default branch and the open-stack release line.
    GIT_VERSION: aperto
    README: |
      # open-tx-isp-git — open ISP kernel driver checkout (branch aperto)

      Open reimplementation of Ingenic's closed TX-ISP kernel driver
      (`tx-isp-<soc>.ko`) for T10-T41, with the same ioctl and `libimp`
      ABI. It works with the vendor `libimp.so` and with the open
      replacement [opensensor/openimp](https://github.com/opensensor/openimp)
      (available through its separate playbook, branch `aperto`).

      ## Why this matters for the Wuuk Y0510

      The Y0510 runs an Ingenic T31X. T31 is the open stack's reference
      SoC on `aperto` (release status, 96.4% vendor-API completeness,
      2h53m clean soak; module 711 KB vs vendor 829 KB). Caveat: the
      upstream device-test campaign exercised SC2336, GC2053 and
      SC301IoT sensors on T31 — the Y0510's SC4336P/SC401AI sensors are
      outside that listed campaign; it does not establish their behaviour
      on the open stack.

      ## Checkout only

      No build lane is wired here. Upstream builds out-of-tree kernel
      modules against a thingino-firmware buildroot output (vendor
      kernel tree, Linux 3.10.14 for T10-T31): `SOC=t31
      ./build_local.sh`, producing `tx-isp-t31.ko`; the T20 driver
      also needs the `external/ingenic-sdk` submodule
      (`git submodule update --init`). Building stays deliberate and is
      not part of this playbook. The checkout is `{{DIR}}/repo`.

      Companion: {{TYPE}} pairs with `openimp.src.pb` (userspace) and,
      for the integrated firmware route, `thingino-aperto.src.pb`. OpenIPC
      is a separate investigation, not this stack's integration. The two ISP repos
      release together on `aperto`; use matching tags when building.

      Sources: [open-tx-isp](https://github.com/opensensor/open-tx-isp/tree/aperto).
      Workflow: https://github.com/rektide/compfuzor/blob/main/doc/cameras/wuuk-y0510.md
  tasks:
    - import_tasks: tasks/compfuzor.includes
