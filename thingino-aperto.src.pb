---
- hosts: all
  vars:
    TYPE: thingino
    INSTANCE: aperto
    REPO: https://github.com/themactep/thingino-firmware
    GIT_VERSION: aperto
    README: |
      # Thingino Aperto sources

      Checkout only: no firmware build or camera flashing is run.
      Aperto integrates OpenIMP and open-tx-isp via
      `BR2_PACKAGE_THINGINO_ISP_OPEN`; it is not the stable/ciao image line.

      The two Wuuk Y0510 profiles are:
      - `wuuk_y0510_t31x_sc401ai_ssv6158`
      - `wuuk_y0510_t31x_sc4336p_ssv6158`

      Identify the sensor before choosing a profile. Both specify 16 MiB flash
      and SSV6158 Wi-Fi. These sensors are documented as 4 MP, not 8 MP/4K.
      The separate `wuuk-y0510.opt.pb` stages and manually flashes a supplied
      full image using `thingino-dfu-rs.opt.pb`.

      See [the camera workflow](https://github.com/rektide/compfuzor/blob/master/doc/cameras/wuuk-y0510.md)
      and [upstream Aperto](https://github.com/themactep/thingino-firmware/tree/aperto).
  tasks:
    - import_tasks: tasks/compfuzor.includes
