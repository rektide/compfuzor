---
type: Guide
title: Wuuk Y0510 — Thingino Aperto and Ingenic source checkouts
description: Manual USB DFU preparation for either Y0510 sensor, with separate host tools and checkout-only firmware/ISP playbooks.
resource: /doc/cameras/wuuk-y0510.md
status: draft
generated:
  by: model:openai/gpt-6.1-sol
  at: 2026-10-20
sources:
  - resource: opencode://ses_ea83bc584ffeiy6zkqTjGR4neC
    title: Implemented and hardware-free checked the Wuuk Aperto and DFU workflow, then connected the Raptor streaming source checkout
  - resource: opencode://ses_ea83b3649ffeBumNEKZgcU9War
    title: Delegated source inspection of OpenIPC T31 sensor and wireless components, plus checkout-only ISP playbooks
  - resource: opencode://ses_ea8384b12ffenXCpLR5ME5jf4N
    title: Independent rendered-helper safety review and hardware-free integration verification
  - resource: opencode://ses_ea83a38faffeT5ccA7C0piNczY
    title: Implemented and isolated-tested pinned native DFU releases, source checkout, and standalone static web-flasher hosting
  - resource: https://github.com/thingino/thingino-dfu-rs/blob/v2.1.1/crates/tdfu-cli/src/images.rs
    title: Pinned CLI read-output semantics permit a pre-created private temporary backup file
  - resource: https://github.com/thingino/thingino-dfu-rs/blob/v2.1.1/crates/tdfu-cli/src/cli.rs
    title: Pinned CLI device-index, read/write and verification argument contract
  - resource: https://github.com/themactep/thingino-firmware/blob/aperto/configs/cameras/wuuk_y0510_t31x_sc401ai_ssv6158/wuuk_y0510_t31x_sc401ai_ssv6158_defconfig
    title: Y0510 SC401AI profile with T31X, SSV6158, and 16 MiB flash
  - resource: https://github.com/themactep/thingino-firmware/blob/aperto/configs/cameras/wuuk_y0510_t31x_sc4336p_ssv6158/wuuk_y0510_t31x_sc4336p_ssv6158_defconfig
    title: Y0510 SC4336P profile with T31X, SSV6158, and 16 MiB flash
  - resource: https://github.com/themactep/thingino-firmware/blob/aperto/package/thingino-isp/Config.in
    title: Aperto open ISP selection and experimental sensor/tuning coverage
  - resource: https://github.com/thingino/thingino-dfu-rs/blob/main/README.md
    title: Native release layout, loader requirements, DFU operations, USB permissions, and static web hosting
  - resource: https://github.com/thingino/thingino-dfu-rs/blob/main/web/src/releases.js
    title: Browser prebuilt picker exposes master and ciao, not Aperto
  - resource: https://github.com/opensensor/openimp/blob/aperto/README.md
    title: OpenIMP release branch, T31 status, and Thingino integration
  - resource: https://github.com/opensensor/open-tx-isp/blob/aperto/README.md
    title: Companion open ISP driver and matching branch guidance
  - resource: https://github.com/gtxaspec/raptor/blob/main/README.md
    title: Raptor camera streaming services, distinct from firmware and ISP driver sources
---

# Wuuk Y0510: Thingino Aperto over USB

The playbooks prepare the host. **They never flash a camera automatically.**
No firmware or ISP code is built.

## Hardware choice still open

The supported Y0510 profiles are Ingenic **T31X + SSV6158**, with either
**SC401AI** or **SC4336P**, 128 MiB RAM and 16 MiB NOR flash. Thingino's camera
documentation calls both sensors **4 MP**, not 8 MP/4K; confirm the actual
hardware rather than selecting by a shop's resolution label.

Identify the sensor from stock firmware logs or physical markings before
choosing an image. DFU identifies the SoC, **not the image sensor**. Do not try
both images as a detection method.

## Separate playbooks

| Playbook | Purpose |
| --- | --- |
| [thingino-dfu-rs.opt.pb](../../thingino-dfu-rs.opt.pb) | Primary native toolkit, prebuilt binaries and their USB loader tree |
| [wuuk-y0510.opt.pb](../../wuuk-y0510.opt.pb) | Image preparation, private backup and explicitly confirmed flash helpers |
| [thingino-aperto.src.pb](../../thingino-aperto.src.pb) | Thingino firmware checkout on `aperto`; no build |
| [openimp.src.pb](../../openimp.src.pb) | OpenIMP userspace checkout on `aperto`; no build |
| [open-tx-isp.src.pb](../../open-tx-isp.src.pb) | Companion kernel ISP checkout on `aperto`; no build |
| [openipc.src.pb](../../openipc.src.pb) | Independent OpenIPC firmware sources; not a ready-made Wuuk image |
| [raptor.src.pb](../../raptor.src.pb) | Raptor camera-streaming services on `main`; checkout only |
| [thingino-dfu-rs.src.pb](../../thingino-dfu-rs.src.pb) | Optional Rust toolkit source checkout; no build |
| [thingino-webflash.srv.pb](../../thingino-webflash.srv.pb) | Optional prebuilt standalone browser flasher, locally served |

Raptor is the camera's streaming application layer, not a firmware image or
an ISP driver. Its source playbook neither builds nor installs it on a camera.

Run playbooks with the local connector, for example:

```sh
ansible-playbook -i 'localhost,' -c local thingino-dfu-rs.opt.pb
ansible-playbook -i 'localhost,' -c local wuuk-y0510.opt.pb
ansible-playbook -i 'localhost,' -c local thingino-aperto.src.pb
ansible-playbook -i 'localhost,' -c local openimp.src.pb
ansible-playbook -i 'localhost,' -c local open-tx-isp.src.pb
```

The toolkit preserves its release's USB loaders beside the binaries. Its
USB permission rule is staged only; apply it deliberately with
`/opt/thingino-dfu-rs/bin/install-udev-rule.sh`, then replug the camera.
The restricted `0660` + `uaccess` rule runs before systemd's seat rules;
it grants the active local session, not arbitrary SSH users. On a headless
host, arrange appropriate access deliberately rather than making USB
world-writable.

Use `-e USERMODE=True` for a user-scope deployment. System-scope package and
link installation require passwordless sudo; the repository's
[bypass flags](../../AGENTS.md#bypass-flags) support render-only iteration.
Changing to user mode changes the install roots: use the generated paths
instead of copying the `/opt` examples below literally.

## Aperto is not the ordinary latest firmware

The firmware checkout tracks upstream `aperto`. Its ISP-stack menu selects
OpenIMP + open-tx-isp on supported devices; upstream still labels sensor and
image-tuning coverage experimental. T31 coverage does not establish that both
Wuuk sensor combinations have been device-tested with this stack.

At inspection on 2026-10-20, the upstream releases listing had Y0510 images for
`firmware-2026-10-04` targeting **ciao**, but no published Aperto firmware
release. The ordinary `releases/latest` URL therefore is **not an Aperto
source**. The helper deliberately requires a full image and SHA-256 supplied
by the operator. No camera image is downloaded during playbook execution.

For an image built or obtained elsewhere, verify its source revision, selected
ISP stack, exact sensor profile, and 16 MiB full-flash layout. A matching checksum
only proves byte identity, not branch identity or hardware suitability.

## Manual backup, prepare, flash

Install the native toolkit and its USB permissions first. Put the camera in
USB boot mode following the hardware procedure, with a data-capable cable.
No unverified reset-button timing or pin-short sequence is encoded here.
Disconnect other cameras; `WUUK_DFU_DEVICE` selects the listed device index
(default `0`). Re-list after a USB re-enumeration if needed.

```sh
/opt/thingino-dfu-rs/bin/thingino-dfu -l
/opt/thingino-dfu-rs/bin/thingino-dfu --diag

# Choose an existing private directory outside the camera/tool deployment.
/opt/wuuk-y0510/bin/backup.sh "$HOME/private/stock-wuuk.bin"

# Only after confirming the sensor; use sc4336p instead in BOTH commands if needed.
/opt/wuuk-y0510/bin/prepare-image.sh sc401ai /path/to/aperto-full-image.bin SHA256
/opt/wuuk-y0510/bin/flash.sh sc401ai "$HOME/private/stock-wuuk.bin" --confirm-wuuk-y0510
```

`SHA256` is a required 64-hex-digit digest from your trusted image source, not
that literal word. Preparation also accepts an explicit HTTPS image URL.
To use another toolkit path or device at runtime:

```sh
WUUK_DFU_BIN=/custom/bin/thingino-dfu WUUK_DFU_DEVICE=1 \
  /opt/wuuk-y0510/bin/backup.sh "$HOME/private/stock-wuuk.bin"
```

The backup helper refuses existing destinations and accepts only a complete
16 MiB read. It writes private `0600` backup and SHA-256 files; store both
off-device. Stock dumps may contain credentials, keys and calibration. Reads
can bootstrap U-Boot into RAM, but do not write flash.

Preparation stages separate sensor-specific images. Flashing checks the
backup and staged-image digests, requires the confirmation flag, then calls
`thingino-dfu -w ... --verify`. It does not erase separately or reboot
automatically. A staged image (or a hard link to it) cannot double as the stock
backup. The helper cannot prove that the backup belongs to the attached camera;
that association remains the operator's responsibility. Keep recovery access.
Do not modify or re-stage an image while a flash is in progress; the helper's
checksum check and the toolkit's file open are separate operations.

If interrupted, a hidden `.wuuk-backup.*` or `.wuuk_y0510_*` temporary file
can remain in the chosen backup directory or `images/`. These are not accepted
as completed backups/images; inspect and remove them deliberately. Restoring
a stock dump is a separate manual full-flash write using the native toolkit;
first verify the dump's checksum and camera identity, and keep the original
backup untouched.

## Self-hosting the browser flasher

This **is available separately**: `thingino-dfu-web.tar.gz` is a built static
site from the Rust toolkit releases, including WASM and `firmware/dfu/` USB
loaders. There is no need to compile the toolkit or deploy a backend for local
WebUSB use. The optional web playbook stages that archive and a loopback server.

```sh
ansible-playbook -i 'localhost,' -c local thingino-webflash.srv.pb
/srv/thingino-webflash/bin/serve.sh
# Open http://localhost:8080 in Chrome/Edge.
```

Nothing serves automatically. The optional systemd unit is linked, not enabled
or started; the foreground helper suffices for local use.

Use Chrome/Edge. WebUSB requires HTTPS except that `http://localhost` counts
as a secure context. For another host, put the static site behind HTTPS; a
plain HTTP LAN address will not suffice. USB permissions are needed on the
**browser's machine**, and serving the site does not grant them.

The upstream prebuilt firmware picker exposes only **master** and **ciao**;
select a supplied local Aperto image rather than expecting an Aperto menu.
The CLI's backup/confirmation checks do not govern the browser: take the
backup and verify the sensor yourself before using the browser's write action.
The optional `dfu-remote` daemon is plaintext and must not be exposed casually;
the playbooks do not start it.

## OpenIPC is a separate investigation

OpenIPC is not another name for OpenIMP or for Thingino Aperto. Its checkout
is useful for inspecting the Ingenic firmware path, but this work does not
claim a tested Y0510 board port, motor/GPIO mapping, or Wi-Fi bring-up. See
`openipc.src.pb`'s generated README for the component-level findings and gaps.
The default T31 build includes plain `sc4336`, not a verified SC4336P match.
An SC401AI driver and tuning parameters exist, but its build selection and
missing descriptor require attention. The `ssv615x-openipc` package is a
wireless lead, not confirmation of the Y0510's SSV6158 SDIO support.
Do not feed generic OpenIPC kernel/rootfs partition downloads to the full-image
Wuuk helper.

## Verification

The camera workflow has a hardware-free integration check:

```sh
python3 tests/integration/wuuk_y0510.test.py
python3 tests/integration/thingino_dfu.test.py
```

It renders the actual Wuuk playbook, syntax-checks generated shell, and uses
a fake DFU executable for both sensors, incomplete/corrupt files, backup
permissions, overwrite refusal, distinct backup/image files, inherited deployment
identity and explicit write/readback arguments. This
does not establish real USB, sensor, ISP, motor or Wi-Fi operation.
HTTPS staging is exercised with a stubbed `curl`, including protocol and
size-cap arguments; this is not a live TLS/network integration test.

The DFU installer check uses tiny local fixture archives to verify preserved
loader layout, checksum refusal, manual-only USB permission installation,
udev rule ordering, and custom web roots in both system and user scope.
The delegated installer checks also exercised the real v2.1.1 x86_64 binary
with `--help` and served the real web archive's page/WASM/loader assets over
loopback HTTP. The aarch64 binary, actual USB access, udev application and
service activation were not exercised.

## Related sources

- [Thingino camera documentation](https://github.com/themactep/thingino-firmware/blob/master/docs/cameras/wuuk-y510.md):
  hardware baseline and alternative SD/cloner procedures; these are not the
  selected primary toolkit here.
- [OpenIMP Aperto](https://github.com/opensensor/openimp/tree/aperto) and
  [open-tx-isp Aperto](https://github.com/opensensor/open-tx-isp/tree/aperto):
  companion stack sources and experimental coverage, not proof of this
  camera's readiness.
- [thingino-dfu-rs](https://github.com/thingino/thingino-dfu-rs): authority for
  USB bootstrapping, release layouts and browser security constraints.
