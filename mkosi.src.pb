---
- hosts: all
  vars:
    REPO: https://github.com/systemd/mkosi
    # Swap size for mkosi.repart/20-swap.conf's @SWAP@ token (stamped at build
    # by image.sh). Fixed min==max: swap sits BEFORE root so root stays last
    # and grows to fill (repart won't move swap to grow it later). Sized >=
    # RAM for hibernate; Type=swap auto-activates + auto-resume via
    # systemd-gpt-auto-generator. ESP size lives in the kit
    # (files/repart/defs/universal.d/10-esp.conf, 384M) — override via
    # REPART_SED if ever needed.
    SWAP_SIZE: "24G"
    # Build-time floor for the disk subimage's ROOT partition. The kit's
    # format.d/50-root.conf floor is 8G -- right for format-time, where root
    # grows into the whole physical disk. But mkosi runs repart --size=auto
    # (hardcoded in mkosi 26's make_image), which sizes the disk to the SUM
    # OF PARTITION MINIMUMS, so the built root lands at exactly its floor --
    # too small for the full-desktop pkgset (~10G installed; the first build
    # died copying the rootfs into an 8G root). 16G gives headroom; on a real
    # disk root still grows into everything the fixed partitions don't claim
    # (GrowFileSystem=yes, root is last).
    MKOSI_ROOT_SIZE: "16G"
    # Official Node binary via mise, private to the toolkit (Debian's nodejs
    # may be built without native TypeScript). Postinst verifies actual TS.
    MKOSI_TOOLKIT_NODE: "26"
    ENV:
      scratchsize: "{{scratchsize|default()}}"
      INSTANCE: git
      hostname: "{{hostname|default('mkosi')}}"
      user: "{{user|default(ansible_user_id)}}"
      password: "{{password|default('CHANGE_OR_ELSE')}}"
    MKOSI_PKGS: []
    # Route all build-time package fetches through the local apt-cacher-rs
    # instance (apt-cacher-rs.src.pb -> apt-cacher-rs-git, listening :3142).
    # Renders [Build] ProxyUrl= below: mkosi marks ProxyUrl multiversal (tools
    # tree + every subimage), passing Acquire::http(s)::Proxy= to apt and
    # http(s)_proxy env into the build sandbox. The cacher upgrades upstream
    # fetches to TLS itself (https_upgrade_mode=Auto), so plain-http repo URLs
    # still get cached, verified packages. Override or disable via extra vars:
    # -e APT_PROXY=http://other:3142/ or -e APT_PROXY= (empty drops the line
    # for portable/offline builds).
    APT_PROXY: http://127.0.0.1:3142/
    # Scratch root for clean builds (seed-clean-build.sh accepts a run
    # directory only directly under it). Created for the rendering user, so
    # that an unprivileged `prepare` can make its run directory; `build` runs
    # as root inside it.
    DIRS:
      - var/builds
    MKOSI_PKGSETS:
      - BASE
      # TODO: eventually support "BASE_{{ARCH}}" parametric pkgsets so the
      # amd64/arm64-specific sets resolve automatically from ARCH.
      - BASE_amd64
      # - WORKSTATION
      # - VIRTUALIZATION
      # - WORKSTATION_X
      # - OPENCL
      # - XPRA
      # - DEVEL
      # - DEBDEV
      # - AUDIO
      # - AUDIO_X
      # - BT
      # - BT_X
      # - RYGEL
      # - RYGEL_X
      # - USERSPACE
      # - JACK
      # - JACK_X
      # - MEDIA
      # - VAAPI
      # - VAAPI_amd64
      # - WORKSTATION_WAYLAND
      # - MEDIA_X
      # - POSTGRES
      # - CONTAINER
      # - BONUS
      # - WORDS
    # Console tier: no graphical environment, no virt-daemons, no db --
    # dev + container runtimes + cli media/audio (2026-10-22 session).
    # Rendered into mkosi.images/console. mise lands via mkosi.postinst
    # (no Debian package; static release binary).
    CONSOLE_PKGSETS:
      - BASE
      - BASE_amd64
      - DEVEL
      - DEBDEV
      - RUST_DEV
      - AUDIO
      - PIPEWIRE
      - VAAPI
      - VAAPI_amd64
      - BT
      - MEDIA
      - CONTAINER_CORE
      - ZIM_HOST_PREREQS
      - SSH
      - WORKSTATION
    # Desktop tier: the console base plus modern KDE (g-maintained sets)
    # and Wayland. umbriel (wlroots compositor) + vicinae (launcher) are
    # SOURCE builds provisioned in-machine via etc/provision/mkosi-desktop,
    # not pkgsets. Rendered into mkosi.images/desktop.
    DESKTOP_PKGSETS:
      - BASE
      - BASE_amd64
      - WORKSTATION
      - AUDIO
      - PIPEWIRE
      - VAAPI
      - VAAPI_amd64
      - BT
      - MEDIA
      - CONTAINER_CORE
      - WORKSTATION_WAYLAND
      - WORKSTATION_KDE_BASE
      - WORKSTATION_KDE
      - SSH
      - ZIM_HOST_PREREQS
    ETC_DIRS:
      - mkosi.images/vps-seed
      - mkosi.images/vps-seed/mkosi.extra/usr/lib/systemd/system-preset
      - mkosi.images/oci
      - mkosi.images/desktop-tree
      - mkosi.images/console
      - mkosi.images/console/mkosi.extra/usr/lib/systemd/system-preset
      - mkosi.images/desktop
      - provision
      - mkosi.images/disk
      - mkosi.images/disk/mkosi.repart
      - mkosi.images/disk/mkosi.extra/usr/local/bin
      - mkosi.profiles/btrfs
      - mkosi.toolkit/mkosi.extra/usr/local/bin
      - mkosi.toolkit/mkosi.extra/opt/compfuzor-toolkit/bin
      - mkosi.toolkit/mkosi.extra/opt/compfuzor-toolkit/seedctl
      - mkosi.toolkit/mkosi.extra/opt/repart-main/bin
      - mkosi.toolkit/mkosi.extra/opt/repart-main/var
      - mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/universal.d
      - mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/format.d
      - mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/seed.d
      - mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/bdr.d
      - mkosi.toolkit/mkosi.extra/opt/compress-tools/bin
    ETC_FILES:
      - name: pkgs.txt
        content: "{{ lookup('template', '../../files/_pkgs') }}"
      # Main-level profiles can carry universal build settings while remaining
      # independently selectable/composable with other profiles.
      - name: mkosi.profiles/btrfs/mkosi.conf
        content: |
          [Build]
          UseSubvolumes=yes
      # --- config-driven multi-build (mkosi.conf + mkosi.images/) ---
      # Main config: universal settings (Distribution/Release/Repositories and
      # Output*/Cache* are main-image-only). Format=none = no main artifact;
      # the deliverables are the subimages selected by Dependencies=.
      - name: mkosi.conf
        content: |
          [Distribution]
          Distribution=debian
          # Suite from vars/common.yaml APT_DEBIAN_SUITE (APT_DEFAULT_DISTRIBUTION,
          # currently forky, with 'unstable' folded to sid). Override per run:
          # -e APT_DEFAULT_DISTRIBUTION=sid
          Release={{APT_DEBIAN_SUITE}}
          Repositories=main,contrib,non-free,non-free-firmware
          # Centralized Debian mirror (vars/common.yaml APT_DEBIAN_MIRROR).
          # mkosi joins "/debian" onto the base itself; fetched through
          # APT_PROXY below either way.
          Mirror={{APT_DEBIAN_MIRROR}}

          [Build]
          CacheDirectory={{DIR}}/var/cache
          PackageCacheDirectory={{DIR}}/var/package-cache
          # btrfs subvolumes (Subvolumes=/DefaultSubvolume= in mkosi.repart/)
          # cannot be created without loopback devices, so build online.
          RepartOffline=no
          # Local apt cache (APT_PROXY at the top of the playbook). Multiversal:
          # proxies the tools tree and every subimage. Coexists with
          # PackageCacheDirectory above (mkosi's on-disk deb cache); the proxy
          # adds HTTP-level dedupe shared with this host's apt and other boxes.
          {% if APT_PROXY %}ProxyUrl={{APT_PROXY}}
          {% endif %}

          [Config]
          # Build only these subimages by default. `image.sh <variant>` overrides
          # via mkosi --dependency to build just one.
          # vps-seed is not in the default set on purpose (lean default: oci
          # only) -- build it with `image.sh vps-seed`. Its old trixie breakage
          # (mkosi-initrd RemovePackages=dpkg purge cascade) is fixed in the
          # subimage conf: the trigger was trixie xfsprogs -> python3-minimal
          # (Depends: dpkg), so no mkosi bump was ever going to help; xfsprogs
          # is opt-in there now.
          Dependencies=oci

          [Output]
          Format=none
          OutputDirectory={{DIR}}/var/output
      # mkosi.repart/ is per-image and NOT inherited by subimages, so it lives
      # INSIDE the disk subimage's dir. It REPLACES mkosi's built-in partition
      # defs entirely (no merge). The layout is the kit's universal.d + the
      # format.d root, embedded VERBATIM under kit filenames (00-grub 10-esp
      # 20-swap 50-root = the universal layout) with only mkosi's build-time
      # population appended (CopyFiles/MountPoint). Do not fork the partition
      # or subvolume layout here — edit files/repart/defs/ instead.
      # @ARCH@/@DATE@/@SWAP@ are rendered at build by `repart render`.
      - name: mkosi.images/disk/mkosi.repart/00-grub.conf
        content: "{{ lookup('file', '../../files/repart/defs/universal.d/00-grub.conf') }}"
      - name: mkosi.images/disk/mkosi.repart/10-esp.conf
        content: |
          {{ lookup('file', '../../files/repart/defs/universal.d/10-esp.conf') }}
          # mkosi build-time population: UKI/kernel artifacts from the image
          # tree's /boot and /efi land in the ESP (kit's is blank — a fresh
          # format has nothing to copy).
          CopyFiles=/boot:/
          CopyFiles=/efi:/
      - name: mkosi.images/disk/mkosi.repart/20-swap.conf
        content: "{{ lookup('file', '../../files/repart/defs/universal.d/20-swap.conf') }}"
      - name: mkosi.images/disk/mkosi.repart/50-root.conf
        content: |
          {{ lookup('file', '../../files/repart/defs/format.d/50-root.conf') | replace('SizeMinBytes=8G', 'SizeMinBytes=' ~ MKOSI_ROOT_SIZE) }}
          # mkosi build-time population: the built rootfs is copied into the
          # dated OS slot subvolume; MountPoint= tells mkosi where the root
          # lives (nspawn/testing).
          # CopyFiles target MUST name the subvolume path explicitly:
          # repart.d(5) copies to the partition's mounted fs root (top level)
          # by default and DefaultSubvolume= does NOT redirect copies -- a
          # bare CopyFiles=/ bakes the OS at subvolid 5 while the default
          # subvol stays empty (image mounts, boots to nothing). Copying
          # through the top-level dir that IS the subvol lands inside it.
          CopyFiles=/:/root/superbfowle/@ARCH@/@DATE@
          MountPoint=/:"subvol=root/superbfowle/@ARCH@/@DATE@,compress=zstd:3,noatime,lazytime"
      # Copy useful scripts INTO the disk image via mkosi.extra/ (overlaid on
      # the rootfs). networkd-static.sh (networkd
      # config: render/gather/from-interfaces), and initrd-rewrite.sh (crack open
      # a cpio initrd, inject files, reseal — runs ON the VPS). Add more as
      # mkosi.extra/<path> entries.
      # Shared include: one payload, prerequisite list, and verified runtime
      # for desktop, desktop-tree, and disk. No fleet compression policy or
      # automatic install/remount lanes are included.
      - name: mkosi.toolkit/mkosi.conf
        content: |
          [Content]
          Packages=bash,btrfs-progs,ca-certificates,coreutils,curl,dosfstools,fdisk,mount,systemd-boot-tools,systemd-repart,udev,util-linux
      - name: mkosi.toolkit/mkosi.extra/opt/compfuzor-toolkit/seedctl/
        src: "{{playbook_dir}}/files/seedctl/"
        copyDir: true
        mode: "u=rwX,go=rX"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/seedctl
        mode: "0755"
        content: |
          #!/bin/sh
          exec /opt/compfuzor-toolkit/bin/node /opt/compfuzor-toolkit/seedctl/cli.ts "$@"
      - name: mkosi.toolkit/mkosi.postinst
        mode: "0755"
        content: "{{ lookup('file', '../../files/mkosi/toolkit.postinst.sh') | replace('COMPFUZOR_TOOLKIT_NODE_VERSION', MKOSI_TOOLKIT_NODE) }}"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/identity.sh
        content: "{{ lookup('file', '../../files/mkosi/identity.sh') }}"
        mode: "0755"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/bin/repart.ts
        content: "{{ lookup('file', '../../files/repart/repart.ts') }}"
        mode: "0755"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/package.json
        content: '{"type":"commonjs"}'
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/slot-lib/package.json
        content: '{"type":"module"}'
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/slot-lib/slots.ts
        content: "{{ lookup('file', '../../files/seedctl/slots.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/slot-lib/devices.ts
        content: "{{ lookup('file', '../../files/seedctl/devices.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/slot-lib/btrfs.ts
        content: "{{ lookup('file', '../../files/seedctl/btrfs.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/slot-lib/offline.ts
        content: "{{ lookup('file', '../../files/seedctl/offline.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/slot-lib/repart-args.ts
        content: "{{ lookup('file', '../../files/seedctl/repart-args.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/bin/repart
        mode: "0755"
        content: |
          #!/bin/sh
          exec /opt/compfuzor-toolkit/bin/node /opt/repart-main/bin/repart.ts "$@"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/universal.d/00-grub.conf
        content: "{{ lookup('file', '../../files/repart/defs/universal.d/00-grub.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/universal.d/10-esp.conf
        content: "{{ lookup('file', '../../files/repart/defs/universal.d/10-esp.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/universal.d/20-swap.conf
        content: "{{ lookup('file', '../../files/repart/defs/universal.d/20-swap.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/universal.d/50-root.conf
        content: "{{ lookup('file', '../../files/repart/defs/universal.d/50-root.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/format.d/50-root.conf
        content: "{{ lookup('file', '../../files/repart/defs/format.d/50-root.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/seed.d/10-esp.conf
        content: "{{ lookup('file', '../../files/repart/defs/seed.d/10-esp.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/seed.d/50-root.conf
        content: "{{ lookup('file', '../../files/repart/defs/seed.d/50-root.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/repart-main/etc/defs/bdr.d/50-root.conf
        content: "{{ lookup('file', '../../files/repart/defs/bdr.d/50-root.conf') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/compress-tools/bin/fstab-options.ts
        content: "{{ lookup('file', '../../files/compress/fstab-options.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/opt/compress-tools/bin/status-fstab-options.ts
        content: "{{ lookup('file', '../../files/compress/status-fstab-options.ts') }}"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/fstab-options
        mode: "0755"
        content: |
          #!/bin/sh
          exec /opt/compfuzor-toolkit/bin/node /opt/compress-tools/bin/fstab-options.ts "$@"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/status-fstab-options
        mode: "0755"
        content: |
          #!/bin/sh
          exec /opt/compfuzor-toolkit/bin/node /opt/compress-tools/bin/status-fstab-options.ts "$@"
      # Live-transfer helpers: the same bdr-* wrappers pivot-bdr.srv.pb
      # installs, shipped at /usr/local/bin so a running desktop (whose root
      # is single-device btrfs) can migrate itself onto the internal disk:
      # bdr-preflight.sh -> BDR_CONFIRM=<disk> bdr-migrate.sh <disk>.
      # Single source: files/pivot-bdr/bin/.
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/bdr-preflight.sh
        content: "{{ lookup('file', '../../files/pivot-bdr/bin/bdr-preflight.sh') }}"
        mode: "0755"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/bdr-migrate.sh
        content: "{{ lookup('file', '../../files/pivot-bdr/bin/bdr-migrate.sh') }}"
        mode: "0755"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/bdr-format.sh
        content: "{{ lookup('file', '../../files/pivot-bdr/bin/bdr-format.sh') }}"
        mode: "0755"
      - name: mkosi.toolkit/mkosi.extra/usr/local/bin/bdr-grub.sh
        content: "{{ lookup('file', '../../files/pivot-bdr/bin/bdr-grub.sh') }}"
        mode: "0755"
      - name: mkosi.images/disk/mkosi.extra/usr/local/bin/networkd-static.sh
        content: "{{ lookup('file', '../../files/mkosi/networkd-static.sh') }}"
        mode: "0755"
      - name: mkosi.images/disk/mkosi.extra/usr/local/bin/initrd-rewrite.sh
        content: "{{ lookup('file', '../../files/mkosi/initrd-rewrite.sh') }}"
        mode: "0755"
      # vps-seed: bootable cpio initrd for a constrained BIOS/MBR VPS.
      - name: mkosi.images/vps-seed/mkosi.conf
        content: |
          # Includes the mkosi-initrd builtin (init + module assembly) AND the fs
          # formatting tools the mkosi-initrd *wrapper* can't take as packages.
          # NOTE: this does NOT inject the running host's kernel modules (the
          # vps-seed.sh wrapper does, via --extra-tree). For a host-tailored
          # initrd for THIS box, use bin/vps-seed.sh instead.
          [Include]
          Include=mkosi-initrd

          [Output]
          Format=cpio
          Output=vps-seed
          # xz = widest old-kernel compat (needs CONFIG_RD_XZ). Level 6 = mid-high,
          # sane memory (9 is ridiculous). BIOS/MBR VPS kernels predate zstd often.
          CompressOutput=xz
          CompressLevel=6
          # zstd alternative (mid-high; needs kernel >= 5.1 / CONFIG_RD_ZSTD):
          #CompressOutput=zstd
          #CompressLevel=15

          [Content]
          # NO xfsprogs by default: trixie xfsprogs Depends python3 ->
          # python3-minimal Depends dpkg, which collides with mkosi-initrd's
          # RemovePackages=dpkg strip: apt cascade-removes every dpkg rdepend
          # (xfsprogs itself!), dpkg deletes its own binaries mid-purge, and
          # later maintainer scripts fail ("dpkg-query/dpkg-divert: not found"
          # -> "too many errors"). Also +~20M compressed (python/libicu/dbus
          # stack rides along). dpkg in an initrd is dead weight anyway: this
          # is a throwaway bootstrap ramdisk, not the installed system -- the
          # received OS keeps its own package manager.
          Packages=
                  e2fsprogs
                  btrfs-progs
                  dosfstools
                  util-linux
                  # rescue SSH: socket-activated sshd (see the 81-vps-seed-ssh
                  # preset below). Root has no password; auth is by injected
                  # authorized_keys (initrd-rewrite --inject, same seam as the
                  # networkd config). Host keys generate fresh per kexec
                  # (RAM-only; the box's real identity stays on disk).
                  openssh-server
          # xfs opt-in: uncomment BOTH lines. The empty RemovePackages= MUST
          # be unindented (indented lines continue Packages=) and AFTER the
          # Include -- mkosi list semantics: an empty value resets the
          # accumulated list, neutralizing the inherited dpkg strip.
          #Packages=
          #        xfsprogs
          #RemovePackages=
      # Enable ssh.socket in the seed: preset order is lexicographic and the
      # FIRST matching line wins, so 81- beats mkosi-initrd's 99-mkosi.preset
      # ("disable *", primarily Debian/Ubuntu). 80-mkosi-ssh.preset is mkosi's
      # own vsock variant (mkosi vm only) — ours is plain TCP :22 on eth0.
      - name: mkosi.images/vps-seed/mkosi.extra/usr/lib/systemd/system-preset/81-vps-seed-ssh.preset
        content: |
          enable ssh.socket
      # oci: the base Debian rootfs as an OCI container image.
      - name: mkosi.images/oci/mkosi.conf
        content: |
          [Output]
          Format=oci
          Output=mkosi-oci
      # console: headless mid tier -- same pkgset machinery, Format=directory
      # (no repart/GPT; build as native root to preserve metadata) feeding the btrfs-native
      # machined path. image.sh selects the btrfs profile for this variant;
      # its universal UseSubvolumes setting belongs at main level, not here.
      # mise has no Debian package; its binary lands via mkosi.postinst.
      - name: mkosi.images/console/mkosi.conf
        content: |
          [Output]
          Format=directory
          Output=mkosi-console
          [Content]
          # Console login parity with the disk flavor (subimages don't see
          # main-config/CLI settings).
          RootPassword={{ENV.password}}
          {% for setname in CONSOLE_PKGSETS %}# {{ setname }} ({{ lookup('pkgs', setname) | length }})
          Packages={{ (lookup('pkgs', setname) | unique) | join(',') }}
          {% endfor %}
      - name: mkosi.images/console/mkosi.postinst
        mode: "0755"
        content: |
          #!/bin/sh
          # Install mise (jdx/mise) — no Debian package; static musl release
          # binary. Host-side finalize script: $BUILDROOT is the image root.
          # --noproxy: GitHub is not behind the apt cacher (ProxyUrl is).
          # The tarball is a mise/ tree (bin/mise is the binary, man/ docs),
          # not a top-level member — extract to a scratch dir and install.
          set -eu
          url="$(curl -fsSL --noproxy '*' -o /dev/null -w '%{url_effective}' https://github.com/jdx/mise/releases/latest)"
          ver="${url##*/tag/}"; ver="${ver#v}"
          tmp="$(mktemp -d)"
          curl -fsSL --noproxy '*' "https://github.com/jdx/mise/releases/download/v${ver}/mise-v${ver}-linux-x64.tar.gz" \
            | tar -xz -C "$tmp"
          install -m 0755 "$tmp/mise/bin/mise" "${BUILDROOT:?}/usr/local/bin/mise"
          install -D -m 0644 "$tmp/mise/man/man1/mise.1" "${BUILDROOT:?}/usr/local/share/man/man1/mise.1"
          rm -rf "$tmp"
          echo "mise v${ver} -> ${BUILDROOT:?}/usr/local/bin/mise"
      # compfuzor-mkosi-openssh: socket-activated sshd (plain TCP :22, same
      # seam as vps-seed). Lexicographic first-match beats any later
      # "disable *" preset. Key-based root only (Debian default
      # prohibit-password) until compfuzor-mkosi-ssh-key bakes authorized_keys.
      - name: mkosi.images/console/mkosi.extra/usr/lib/systemd/system-preset/81-console-ssh.preset
        content: |
          enable ssh.socket
      # ansible inventory for installed machines. Names resolve via
      # libnss-mymachines when the host nsswitch lists `mymachines`
      # (fallback: the ADDRESSES column of `machinectl list`).
      - name: ansible-machines.ini
        content: |
          # Machines built by image.sh, installed via machine-install.
          [mkosi-machines]
          mkosi-console ansible_user=root
      # Data-driven provisioning: which playbooks each machine gets.
      # machine-install-provision reads etc/provision/<machine> (CLI args
      # still win; missing file falls back to historical defaults). One
      # playbook per line, # comments. Tiers declare their own provisioning
      # here instead of the bin carrying the knowledge.
      - name: provision/mkosi-console
        content: |
          # Provisioning for the console tier machine (mkosi.images/console).
          # mise-languages: node/rust as mise declarations (same model as
          # the desktop tier; the image bakes no runtimes).
          mise.opt.pb
          mise-languages.etc.pb
          zim.opt.pb
      - name: provision/mkosi-desktop
        content: |
          # Provisioning for the desktop tier machine (mkosi.images/desktop):
          # house user setups + the Wayland source stack, built in-machine
          # (their PKGS lanes install build deps; see machine-install.ts).
          # block-in-file precedes zim: the config subsystem's processors
          # exec it during config assembly. mise-pnpm precedes all source
          # builds: it owns PNPM_HOME/PATH + a system pnpm (via mise), so
          # lanes stop depending on runner-injected env (retire PNPM_ENV in
          # machine-install.ts once this is proven in-machine). atuin rides
          # mise's config too; its zsh module lands via the zimrc channel.
          # Policy roles run as playbooks, not runner plumbing:
          # resolved-mdns.etc.pb (fleet mDNS) and ssh-key.etc.pb
          # (operator authorized_keys) close out the list.
          # 2026-11-11 extension per design/starting-workspace/draft0.glm53m.md:
          # after the proven prefix come ZIM producers (git) and the shell
          # foundation (zsh), then the jj stack and the agent/ATProto line
          # (opencode, atgc, vit, hex) riding mise-pnpm, kitty's config via
          # block-in-file, and term-preserver (root provisioning sidesteps
          # its /opt chown handoff). The umbriel stack gains the portal and
          # user config between source and vicinae (portal builds against
          # the compositor; vicinae delivers keybindings into umbriel.etc's
          # consumer host). Policy roles still close the list.
          # 2026-11-11 ruling: jj comes BAKED via the WORKSTATION pkgset
          # (Debian jujutsu, also the provisioning prereq for jj-colocated
          # source deploys) -- jujutsu.src.pb is out. mise-languages.etc.pb
          # follows mise.opt.pb: node/rust are mise declarations, not image
          # packages (nodejs/npm dropped from WORKSTATION, nodejs/
          # node-corepack dropped from ZIM_HOST_PREREQS).
          # 2026-11-12: noctalia-greeter.src.pb closes the desktop stack --
          # greetd + the Noctalia greeter under /usr (see doc/noctalia) --
          # and noctalia-greeter-dm.etc.pb wires greetd as THE display
          # manager (sddm inert via the display-manager.service alias).
          # The image boots the greeter; the cutover automation lives in a
          # named playbook, not the greeter installer.
          mise.opt.pb
          mise-languages.etc.pb
          mise-pnpm.etc.pb
          atuin.opt.pb
          block-in-file.src.pb
          zim.opt.pb
          git.etc.pb
          zsh.etc.pb
          jj-waltz.src.pb
          opencode.src.pb
          atgc.src.pb
          vit.src.pb
          hex.src.pb
          kitty.etc.pb
          term-preserver.opt.pb
          umbriel.src.pb
          xdg-desktop-portal-umbriel.src.pb
          umbriel.etc.pb
          vicinae.src.pb
          noctalia-greeter.src.pb
          noctalia-greeter-dm.etc.pb
          resolved-mdns.etc.pb
          ssh-key.etc.pb
      # Tree-model twin of the above: identical playbook chain, addressed
      # at the directory output (provision resolves var/output/<name>/ as
      # a directory target). Keep both lists in lockstep.
      - name: provision/mkosi-desktop-tree
        content: |
          mise.opt.pb
          mise-languages.etc.pb
          mise-pnpm.etc.pb
          atuin.opt.pb
          block-in-file.src.pb
          zim.opt.pb
          git.etc.pb
          zsh.etc.pb
          jj-waltz.src.pb
          opencode.src.pb
          atgc.src.pb
          vit.src.pb
          hex.src.pb
          kitty.etc.pb
          term-preserver.opt.pb
          umbriel.src.pb
          xdg-desktop-portal-umbriel.src.pb
          umbriel.etc.pb
          vicinae.src.pb
          noctalia-greeter.src.pb
          noctalia-greeter-dm.etc.pb
          resolved-mdns.etc.pb
          ssh-key.etc.pb
      # desktop: KDE Plasma 6 / Wayland tier - console base + modern KDE
      # sets + wayland-y extras. Format=disk with mkosi's BUILT-IN partition
      # defs (standard ESP + root; systemd-boot + UKI from Bootable=yes) -
      # deliberately NOT the universal-kit layout; that stays owned by the
      # disk sample. dd-able to USB for UEFI boot (see README).
      - name: mkosi.images/desktop/mkosi.conf
        content: |
          [Include]
          Include=../../mkosi.toolkit
          [Output]
          Format=disk
          Output=mkosi-desktop
          # Disk sizing: NO OutputSize -- repart accounts CopyFiles content
          # UNCOMPRESSED (the build tree is ~17G apparent even though the
          # host's compressed btrfs shows ~7G), so a pinned 12G disk can
          # never satisfy the root's content. The disk auto-sizes to
          # ESP(1G) + root floor. The artifact lands ~21G logical but
          # stays SPARSE on the host (~8G real); dd targets need >= that.
          # (RootSizeMinBytes= is rejected by mkosi 27 "Unknown setting";
          # sizing lives in mkosi.repart/50-root.conf.)
          [Content]
          Bootable=yes
          # Console login parity (subimages are separate mkosi invocations).
          RootPassword={{ENV.password}}
          # Bootable=yes wants the split-out systemd-boot EFI binary.
          Packages=systemd-boot-efi
          # First-boot root growth (see the mkosi.extra repart.d def below):
          # dd-ed sticks larger than the image grow root on first boot;
          # mkosi.toolkit supplies the systemd-repart executable.
          {% for setname in DESKTOP_PKGSETS %}# {{ setname }} ({{ lookup('pkgs', setname) | length }})
          Packages={{ (lookup('pkgs', setname) | unique) | join(',') }}
          {% endfor %}
      # First-boot root growth: systemd-repart.service applies
      # /usr/lib/repart.d defs once at first boot. The root def carries
      # Weight=10 so growth favors root over the 20-swap def (Weight=1):
      # both partitions grow, root gets the lion's share. Provisioning-
      # time headroom is just the build's OutputSize margin -- no offline
      # grow pass (deliberately dropped 2026-10-30: smaller artifact,
      # first boot does real sizing).
      - name: mkosi.images/desktop/mkosi.extra/usr/lib/repart.d/50-grow-root.conf
        content: |
          [Partition]
          Type=root
          Weight=10
      # First-boot swap: created from free space (appended after root) on
      # first boot, keeping the BUILT artifact at ESP+content. Discoverable
      # `swap` type => systemd-gpt-auto-generator activates it with no
      # fstab. 16G floor ("lots more on lots of systems"), 64G ceiling so
      # huge disks don't hand half themselves to swap; Weight=1 vs root 10.
      - name: mkosi.images/desktop/mkosi.extra/usr/lib/repart.d/20-swap.conf
        content: |
          [Partition]
          Type=swap
          Format=swap
          Label=swap
          SizeMinBytes=16G
          SizeMaxBytes=64G
          Weight=1
      # Build-time partition defs (a custom mkosi.repart/ REPLACES mkosi's
      # built-ins -- previously avoided, now deliberate: we want a bigger
      # fixed ESP and a btrfs root, neither of which the built-ins offer).
      # Shapes mirror the universal-kit disk sample minus its BIOS-grub and
      # A/B subvolume machinery: desktop is UEFI-only with a flat root.
      - name: mkosi.images/desktop/mkosi.repart/10-esp.conf
        content: |
          # EFI System Partition, 1G fixed: one UKI is ~238M, so 512M
          # (the built-in sizing) holds barely one kernel -- 1G fits
          # three-plus UKIs plus fwupd bits. Fixed so it never fights
          # root for growth weight.
          [Partition]
          Type=esp
          Format=vfat
          Label=esp
          SizeMinBytes=1G
          SizeMaxBytes=1G
          CopyFiles=/boot:/
          CopyFiles=/efi:/
      - name: mkosi.images/desktop/mkosi.repart/50-root.conf
        content: |
          # Discoverable root (auto-mounted by systemd-gpt-auto-generator),
          # flat btrfs (compress on mount, not mkfs-level), no SizeMaxBytes
          # so root grows by weight into what ESP leaves. First boot grows
          # it further (shipped repart.d defs) and appends swap.
          # SizeMinBytes is LOAD-BEARING: this repart, offline, does NOT
          # grow partitions to fit CopyFiles content -- without a floor
          # root gets its 256M default and the copy fails ("contents
          # don't fit"). The floor must exceed the build's UNCOMPRESSED
          # content (~17G apparent; the host's compressed btrfs shows
          # ~7G -- du lies here) PLUS provisioning headroom (in-machine
          # builds add ~2G; root==content means zero free at provision).
          # First boot still grows root further (Weight=10 vs swap).
          # MountPoint= splits PATH:OPTIONS on COLONS -- compress=zstd:3
          # parses as extra args and the whole option is dropped; plain
          # compress=zstd (level 3 is the default anyway).
          [Partition]
          Type=root
          Format=btrfs
          Label=root
          SizeMinBytes=20G
          GrowFileSystem=yes
          CopyFiles=/:/
          MountPoint=/:compress=zstd,noatime,lazytime
      # Tree-model output: the same desktop (pkgsets, postinst) as a
      # directory-shaped BTRFS SUBVOLUME -- image.sh selects the native
      # btrfs profile (UseSubvolumes=yes). No deployment slot is required.
      # Boots nothing by itself: consumers replicate/install/personalize
      # it separately. Deliberate parity
      # with the raw variant above -- same DESKTOP_PKGSETS loop.
      - name: mkosi.images/desktop-tree/mkosi.conf
        content: |
          {% if not (MKOSI_SEED_TREE | default(false) | bool) %}
          [Include]
          Include=../../mkosi.toolkit
          {% endif %}
          [Output]
          Format=directory
          Output=mkosi-desktop-tree
          [Content]
          Bootable=yes
          RootPassword={{ENV.password}}
          # Bootable=yes wants the split-out systemd-boot EFI binary
          # (parity with the raw variant; UKIs land in the tree's /boot).
          Packages=systemd-boot-efi
          {% if MKOSI_SEED_TREE | default(false) | bool %}
          Packages=bash,btrfs-progs,ca-certificates,coreutils,curl,dosfstools,fdisk,mount,systemd-boot-tools,systemd-repart,udev,util-linux
          {% endif %}
          {% for setname in DESKTOP_PKGSETS %}# {{ setname }} ({{ lookup('pkgs', setname) | length }})
          Packages={{ (lookup('pkgs', setname) | unique) | join(',') }}
          {% endfor %}
      # desktop and desktop-tree inherit mise + the toolkit runtime from
      # mkosi.toolkit, including the build-time executable/TypeScript checks.
      # Sample subimage that consumes the compfuzor PKGSETS list.
      # This is the config-driven replacement for build-debian.sh's
      # --package "$(commaSep etc/pkgs.txt)": the same lookup('pkgs') that
      # renders etc/pkgs.txt is rendered into Packages= per-pkgset. mkosi merges
      # multiple Packages= lines, so we emit one commented line per set for
      # easy review. Toggle sets via MKOSI_PKGSETS at the top of the playbook;
      # this image picks them up with no bin edit. Not in the default
      # Dependencies= (heavy) — build with: image.sh disk
      - name: mkosi.images/disk/mkosi.conf
        content: |
          [Include]
          Include=../../mkosi.toolkit
          [Output]
          Format=disk
          Output=mkosi-disk
          [Content]
          Bootable=yes
          # Console login: rendered from ENV password (-e password=… at the
          # playbook). Lives HERE because subimages are separate mkosi
          # invocations -- main-config/CLI settings don't reach them; without
          # this, Debian's package-default root is locked and the image has
          # no console login at all.
          RootPassword={{ENV.password}}
          # Bootable=yes wants a bootloader binary; Debian splits systemd-boot
          # out of the main systemd package (mkosi looks in
          # /usr/lib/systemd/boot/efi). The 00-grub BIOS-boot partition in
          # mkosi.repart/ is the kit's own grub flow, not mkosi's bootloader.
          Packages=systemd-boot-efi
          {% for setname in MKOSI_PKGSETS %}# {{ setname }} ({{ lookup('pkgs', setname) | length }})
          Packages={{ (lookup('pkgs', setname) | unique) | join(',') }}
          {% endfor %}
    BINS:
      - name: seedctl
        exec: |
          exec node "{{ETC}}/mkosi.toolkit/mkosi.extra/opt/compfuzor-toolkit/seedctl/cli.ts" "$@"
      - name: build-debian.sh
        exec: |
          # btrfs rootdir recommended!

          commaSep(){
            paste -sd, "$1"
          }
          mkosi \
            --distribution debian \
            --release {{APT_DEBIAN_SUITE}} \
            --format disk \
            --checksum \
            --root-password "$PASSWORD" \
            --include mkosi-vm \
            --package "$(commaSep etc/pkgs.txt)" \
            --repository-key-fetch yes \
            --output image.raw \
            "$@"
      - name: run-nspawn.sh
        exec: |
          systemd-nspawn --boot --image image.raw "$@"
      - name: vps-seed.sh
        exec: |
          # vps-seed: a HOST-TAILORED bootable initrd for a constrained BIOS/MBR VPS.
          # Wraps mkosi-initrd, which injects THIS box's kernel modules + firmware
          # (so the result boots on this kernel). mkosi-initrd does NOT accept extra
          # packages, so this ships fs *kernel modules* (mount ext4/xfs/btrfs) but
          # NOT the mkfs.* formatting tools. For an initrd WITH formatting tools
          # (generic, not host-tailored), build the mkosi.images/vps-seed/ subimage
          # via `image.sh vps-seed`. $1 = output name (default vps-seed), rest
          # passed through to mkosi-initrd, e.g.:
          #   vps-seed.sh myseed --profile network,lvm --kernel-version $(uname -r)
          NAME="${1:-vps-seed}"; shift || true
          OUTDIR="${VPS_SEED_OUTDIR:-${DIR}/var/output}"
          mkdir -p "$OUTDIR"
          mkosi-initrd --format cpio --output "$NAME" --output-dir "$OUTDIR" "$@"
      - name: image.sh
        basedir: etc
        exec: |
          # image.sh [variant] — build the mkosi.conf graph from etc/.
          # No arg: build the subimages listed in mkosi.conf [Config] Dependencies=.
          # With a variant: build just that mkosi.images/<variant>/ via
          # mkosi --dependency. Examples: image.sh vps-seed ; image.sh oci
          #
          # @DATE@ tokens in the config tree (e.g. the dated home subvol) are
          # rendered at BUILD time by `repart render` (env
          # MKOSI_DATE=YYYYMMDD, else today) into an on-disk scratch copy
          # (/opt/repart-main/var — never tmpfs); etc/ stays tokenized, never stale.
          DATE="${MKOSI_DATE:-}"
          case "$DATE" in *[!0-9]*) echo "Error: bad MKOSI_DATE '$DATE' (want YYYYMMDD)" >&2; exit 1 ;; esac
          # Regeneration does not prune old generated files. Never let a stale
          # per-image payload mask the shared toolkit (or run a second postinst).
          # Retirement is operator-owned; a fresh generated config tree is safe.
          for legacy in mkosi.images/disk/mkosi.extra/opt/repart-main \
            mkosi.images/disk/mkosi.extra/usr/local/bin/identity.sh \
            mkosi.images/desktop/mkosi.postinst mkosi.images/desktop-tree/mkosi.postinst; do
            [ ! -e "{{ETC}}/$legacy" ] || {
              echo "Error: retire legacy generated $legacy explicitly before building; see README.md: shared image toolkit" >&2
              exit 1
            }
          done
          mkdir -p "{{DIR}}/var/output" "{{DIR}}/var/cache" "{{DIR}}/var/package-cache" "{{DIR}}/var/tmp"
          # Render the whole mkosi tree through the public repart seam. This
          # resolves DATE, ARCH, and SWAP before mkosi sees any configuration.
          REPART="${REPART_DIR:-/opt/repart-main}"
          [ -x "$REPART/bin/repart" ] || { echo "Error: install repart.opt.pb first" >&2; exit 1; }
          # The toolkit copied into the guest is an opaque payload: preserve
          # its tokens so the spawned machine renders its own future trees.
          args=(render --from {{ETC}} --swap "{{SWAP_SIZE}}" \
            --preserve mkosi.toolkit/mkosi.extra)
          [ -z "$DATE" ] || args+=(--date "$DATE")
          BUILD="$("$REPART/bin/repart" "${args[@]}")"
          trap 'rm -rf "$BUILD"' EXIT
          echo "date stamp: ${MKOSI_DATE:-today}" >&2
          # RepartOffline=no lives in the MAIN config (universal scope:
          # subimages cannot set it) because disk builds need loop devices --
          # but that makes mkosi demand root for EVERY build. Lean variants
          # (no disk in the set: vps-seed, oci, or the no-arg default) never
          # touch repart: re-enable offline for them so they build as a
          # normal user. Extra args after the variant pass through to mkosi.
          variant=""; [ "$#" -gt 0 ] && { variant="$1"; shift; }
          [ "$variant" = disk ] || set -- --repart-offline=yes "$@"
          # A build subvolume is independent of a deployment root slot.
          # The main-level btrfs profile carries universal UseSubvolumes=yes;
          # additional caller profiles compose through mkosi's native parser.
          case "$variant" in console|desktop-tree) set -- --profile=btrfs "$@" ;; esac
          # console/desktop postinsts fetch the mise release from github.com:
          # the sandbox has no DNS by default (apt only works through the
          # apt-cacher, which resolves hostnames for its clients).
          # network for postinsts that fetch (mise from github; the cacher
          # is bare-IP but github is not). desktop-tree matches desktop* --
          # any future tier twin (X-tree etc.) gets it too.
          case "$variant" in console|desktop*|disk) set -- --with-network=yes "$@" ;; esac
          [ -n "$variant" ] && set -- --dependency "$variant" "$@"
          # Ask mkosi for the effective graph: caller options or an added
          # dependency/profile can select directory outputs under any name.
          # A rootless directory loses native package UID/GID and privileged
          # metadata. Do not try to reconstruct it after the build.
          (
            set -o pipefail
            mkosi -B -f -C "$BUILD" "$@" --json summary | python3 -c '
          import os, sys, json
          from pathlib import Path

          directories = [i for i in json.load(sys.stdin)["Images"] if i["Format"] == "directory"]
          if directories:
              native = (os.getuid() == os.geteuid() == os.getgid() == os.getegid() == 0
                        and all(Path(f"/proc/self/{kind}_map").read_text().split() == ["0", "0", "4294967295"]
                                for kind in ("uid", "gid")))
              if not native:
                  sys.exit("Error: directory images require native root; run sudo bin/image.sh <variant> "
                           "(not root in a user namespace)")
              if any(i["ForeignUIDRange"] for i in directories):
                  sys.exit("Error: directory images for native provisioning require ForeignUIDRange=no")
          '
          ) || exit 1
          mkosi -B -f -C "$BUILD" "$@"
      # depsolve.ts (files/mkosi/depsolve.ts, copied raw): pre-solve the
      # subimage Packages= lists against a scratch apt root BEFORE burning a
      # build on apt resolution failures (one conflict per mkosi run
      # otherwise). README "pre-solving package dependencies".
      - name: depsolve.ts
        src: depsolve.ts
        raw: true
        mode: "0755"
      - name: identity.sh
        src: identity.sh
        raw: true
      - name: debian-pkgs.sh
        src: debian-pkgs.sh
        raw: true
      - name: machine-install.ts
        # Multi-call bin (busybox style, dispatches on invoked name):
        # machine-install-image (btrfs-native machined install) /
        # machine-install-provision (compfuzor playbooks inside the
        # machine) / machine-install (compose). Run with --link once to
        # create the sibling symlinks. See the README section.
        src: machine-install.ts
        raw: true
        mode: "0755"
      - name: qemu.sh
        # UEFI rehearsal launcher: raw image or physical device under OVMF,
        # FOREGROUND QEMU with ephemeral writes (snapshot overlay), private
        # per-run OVMF vars, serial/QEMU logs + QMP socket + pid + final
        # exit status in a durable named run dir. Refuses targets with any
        # mount (matched by device number, btrfs-alias proof) or active
        # swap. No mount/unmount/slot/probe logic — deployment layer owns
        # that. See doc/mkosi/qemu.md.
        src: qemu.sh
        raw: true
        mode: "0755"
      - name: status-qemu.sh
        # On-demand report for one qemu.sh run: live (pid starttime+argv
        # identity, QMP query-status) vs exited vs stale (pid reused/dead)
        # vs broken; log tails; guest verdict ONLY from the deployment
        # layer's USB_BOOT_CHECK_FAILURES marker (end marker is not a pass;
        # QEMU exit is not guest boot). Unreadable receipts are named, not
        # treated as absent. --check maps states to exit codes.
        src: status-qemu.sh
        raw: true
        mode: "0755"
      - name: qemu-lib.sh
        # Shared runtime sourced by qemu.sh and status-qemu.sh — must ship
        # with them (state-dir resolution, quiescence checks, pid identity,
        # QMP client, probe summary).
        src: qemu-lib.sh
        raw: true
        mode: "0755"
      - name: target-sync.ts
        # Ongoing flip-forward delivery of the built desktop tree to a
        # target btrfs: RO snapshot chain (transport baselines, incremental
        # send -p previous tip) + one writable <datestamp>-active slot per
        # sync as the live system (device config from the current default,
        # seedctl identity arm, default-subvol flip). --seed adopts an
        # existing host/target RO pair as chain tip. Transport: plain
        # --proto 2 by default (target re-encodes at its receive-time
        # mount policy; compress= guard enforced), --transport encoded
        # preserves sender frames. Both send/receive exits checked;
        # read-only + received-UUID verified before the active slot.
        # stream bytes recorded in the sync receipt. No prune, no
        # overwrite; ssh transport future. See README "target-sync".
        src: target-sync.ts
        raw: true
        mode: "0755"
    README: |
      # mkosi-git

      Installs the **mkosi** image builder (from git) and provides bins to build
      Debian disk images, a BIOS/MBR VPS initrd seed, and clone-identity tooling.

      ## quick start

          ansible-playbook -i 'localhost,' -c local mkosi.src.pb
          cd /usr/local/src/mkosi-git
          bin/image.sh                          # build default subimage (oci)
          bin/image.sh disk                     # full disk image, universal layout
          bin/depsolve.ts                       # pre-solve disk pkgsets (see below)
          MKOSI_DATE=20260901 bin/image.sh disk # explicit slot date
          bin/vps-seed.sh myseed                # host-tailored initrd (this kernel)
          sudo bin/seedctl identity arm --root /mnt  # arm an offline clone's next boot

      ## bins (`bin/`)

      | bin | what it does |
      |---|---|
      | `build.sh` | legacy: builds `image.raw` (Debian disk + mkosi-vm, vars suite) from `etc/pkgs.txt` via CLI |
      | `run-nspawn.sh` | boots `image.raw` in systemd-nspawn |
      | `image.sh [variant]` | **config-driven multi-build** — builds the `etc/mkosi.conf` graph; `image.sh vps-seed` / `oci` builds one subimage via `mkosi --dependency` |
      | `depsolve.ts` | **pre-solve dependencies** — simulate a subimage's `Packages=` against a scratch apt root; `--fix` converges stale names/conflicts in seconds instead of one failed build per apt error |
      | `vps-seed.sh [name] [mkosi-initrd opts…]` | HOST-tailored initrd (cpio) for this box's kernel via `mkosi-initrd`. Ships fs *kernel modules* (mount ext4/xfs/btrfs) but NOT mkfs.\* tools |
      | `seedctl` | Inspect/install a seed; arm an offline clone or replicate a Btrfs snapshot independently |
      | `identity.sh` | Legacy standalone identity utility; separate disk-UUID-changing mode — see below |
      | `debian-pkgs.sh essential\|recommends\|suggests\|all [pkgs…]` | screen Debian package tiers to stdout for review |
      | `machine-install.ts` + `machine-install-image` / `machine-install-provision` | **multi-call machine bin** — image: btrfs-native machined install (subvolume snapshot O(1) or reflink copy); provision: compfuzor user-mode playbooks inside the machine; bare `machine-install` composes both. `--link` creates the mode symlinks; see below |
      | `qemu.sh` | **UEFI rehearsal launcher** — boots a raw image or a physical device under OVMF, foreground QEMU, ephemeral writes (snapshot overlay), private OVMF vars, serial+QEMU logs, QMP socket, pid and final exit status in a durable named run dir. Refuses mounted/swap-active targets. `doc/mkosi/qemu.md` |
      | `status-qemu.sh` | on-demand report for one run: live (pid identity + QMP `query-status`) vs exited vs stale vs broken, log tails, guest verdict only from `USB_BOOT_CHECK_FAILURES` |
      | `target-sync.ts` | **flip-forward target delivery** — ongoing sync of the built desktop tree to a mounted btrfs target: retained RO snapshot chain (incremental `send -p` previous tip, plain `--proto 2` default so the target re-encodes at its receive-time mount policy) + a writable `root/<family>/<arch>/<datestamp>-active` slot per sync (device config from the current default, fresh identity, default-subvol flip). Old actives stay as rollback points |

      ## target-sync (ongoing flip-forward delivery)

      The desktop line's delivery model (2026-11-12): the built tree on the
      host is the living source; each sync advances a READ-ONLY snapshot
      chain that is the transport baseline, and the target boots a writable
      `<datestamp>-active` slot snapshotted from the latest receive:

          bin/target-sync.ts --name superbfowle-usb --seed greeter-updated   # first adoption (marker only)
          bin/target-sync.ts --name superbfowle-usb --target /mnt/usb-top   # each later sync
          # transport/compression: plain proto-2 recompresses at the target's
          # receive-time mount policy (guard enforces compress=); --transport
          # encoded preserves the sender's stored frames instead.

      Per sync: RO snapshot `var/replication/<name>/<date>` of the tree →
      incremental `btrfs send -p <previous tip>` → receive on the target
      (`replication/<date>`, RO, retained) → RW snapshot
      `root/superbfowle/amd64/<date>-active` → device config (fstab,
      hostname, hosts, locale.conf, systemd-network dropins) copied from the
      CURRENT default subvol → `seedctl identity arm` → default subvol
      flipped to the new active (the ESP is untouched; boot follows the
      default subvol). The host-side marker (`var/replication/<name>/
      .tree-sync.last`) pins the chain tip and the target fs UUID. Nothing
      is pruned or overwritten: pick a new `--date` for same-day re-syncs,
      flip back to a prior `-active` for rollback. Local mounted targets
      only for now.

      ## config-driven multi-build (`etc/mkosi.conf` + `etc/mkosi.images/`)

      `image.sh console` and `image.sh desktop-tree` select the native `btrfs`
      profile (`mkosi.profiles/btrfs/mkosi.conf`, `UseSubvolumes=yes`): their
      roots/outputs are btrfs subvolumes, not dated deployment slots. Workspace
      and output locations must support btrfs subvolumes; failure is an error
      rather than a plain-directory fallback. Select it directly with
      `mkosi --profile=btrfs`, or compose it with other profiles. It carries a
      universal build setting, so it applies across the selected build graph.
      These builds inherit the backing filesystem's compression policy; this
      profile neither selects a compression level nor remounts the host.

      `var/builds/` is the scratch root for clean builds: the playbook creates
      it for the rendering user, `seed-clean-build.sh` accepts a run directory
      only directly under it (`var/builds/run.*`, on Btrfs), `prepare` runs
      unprivileged and `build` as root inside that run.

      `image.sh` drives the mkosi config tree in `etc/`:

      - `etc/mkosi.conf` — main config: universal settings (Distribution/Release/
        Repositories, Output\*/Cache\* dirs → `var/`). `Format=none` (no main
        artifact); `Dependencies=oci` selects which subimages build (lean
        default; `image.sh <variant>` builds any one subimage explicitly).
      - `mkosi.images/vps-seed/` — bootable cpio initrd (`Include=mkosi-initrd`
        + ext4/btrfs/dos formatting tools + socket-activated sshd: `ssh.socket`
        enabled via `mkosi.extra/…/81-vps-seed-ssh.preset` — first-match preset
        beats mkosi-initrd's `disable *`; login by `authorized_keys` injected
        on the box, host keys fresh per kexec). xz level 6 (commented zstd 15).
        **Generic** — does NOT inject host kernel modules; for a host-tailored
        initrd use `vps-seed.sh` (on the target box: mkosi-initrd copies the
        host's `/etc/apt` into its build sandbox, so running it on a repo-heavy
        workstation fails at apt update, not our bug). **No xfsprogs by
        default**: trixie xfsprogs → python3-minimal (`Depends: dpkg`) collides
        with mkosi-initrd's `RemovePackages=dpkg` strip — apt cascade-removes
        the rdepends (xfsprogs itself), dpkg kills its own binaries mid-purge,
        maintainer scripts die ("too many errors") — and it costs +~20M
        compressed. The conf carries a two-line xfs opt-in (add xfsprogs +
        unindented empty `RemovePackages=` to reset the inherited strip). dpkg
        in an initrd is dead weight: the seed is a throwaway bootstrap ramdisk;
        the received OS keeps its own package manager. Not in the default
        `Dependencies=` (deliberate: lean default).
      - `mkosi.images/oci/` — base Debian rootfs as an OCI container image.
      - `mkosi.images/disk/` — **sample** full disk image that consumes the
        compfuzor `PKGSETS` list. `Bootable=yes`, and its `mkosi.repart/` makes
        the root a **btrfs on the universal kit scheme**: OS in subvol
        `/root/superbfowle/<arch>/<yyyymmdd>` (the default subvol; not
        top-level subvolid 5) plus a dated `/home/superbfowle/<yyyymmdd>`
        home subvol. 10-root.conf embeds files/repart/defs/format.d/50-root.conf
        verbatim and adds only CopyFiles/MountPoint — the subvolume layout is
        declared in ONE place. Not in
        default `Dependencies=` (heavy) — build with `image.sh disk`. See
        "wiring PKGSETS into a subimage" below.

      To add a build: drop another `mkosi.images/<name>/mkosi.conf`. Build one
      with `image.sh <name>` (no bin edit needed). Note: mkosi's `--dependency`
      **appends** to the main's `Dependencies=` rather than replacing it, so
      `image.sh disk` builds disk *plus* the default lean set (vps-seed, oci);
      to isolate one, comment the main's `Dependencies=` line.

      ## wiring PKGSETS into a subimage

      The compfuzor package-list machinery (`MKOSI_PKGSETS` → `lookup('pkgs')`
      → the same list that renders `etc/pkgs.txt`) renders into a subimage's
      `Packages=`. mkosi **merges multiple `Packages=` lines**, so we emit one
      commented line per pkgset for easy review:

          [Content]
          {% for setname in MKOSI_PKGSETS %}# {{ setname }} ({{ lookup('pkgs', setname) | length }})
          Packages={{ (lookup('pkgs', setname) | unique) | join(',') }}
          {% endfor %}

      (`lookup('pkgs', setname)` resolves just that one set.) Toggle which sets
      resolve via `MKOSI_PKGSETS` at the top of the playbook (currently `BASE,
      BASE_amd64` = 238 pkgs; uncomment the rest for a ~1000-pkg workstation
      image). Use this for full disk/workstation subimages — keep initrd/oci
      subimages lean with explicit `Packages=`.

      ## shared image toolkit

      `desktop`, `desktop-tree`, and `disk` include `mkosi.toolkit/`: one extra
      tree and postinst, not per-variant copies of source or definitions.
      Public guest commands are `repart`, `fstab-options`, and
      `status-fstab-options`, and `seedctl status --live` under `/usr/local/bin`.
      The kit's `bin/seedctl` runs the same live report on the builder. Repart's compatible private
      entrypoint remains `/opt/repart-main/bin/repart`; its canonical definitions
      remain tokenized for the target's future renders. The toolkit also
      ships the pivot-bdr live-transfer wrappers at `/usr/local/bin/bdr-*.sh`
      (single source: `files/pivot-bdr/bin/`), so a running desktop can
      migrate itself onto the internal disk — see pivot-bdr's README,
      "live transfer from the mkosi desktop".

      The postinst installs mise, then official Node `{{MKOSI_TOOLKIT_NODE}}`
      into `/opt/compfuzor-toolkit/` (override via `MKOSI_TOOLKIT_NODE`). Wrappers
      use that private runtime, not Debian nodejs, user shims, or sudo-user
      discovery. Builds fail unless actual guest type stripping, the toolkit
      command help paths, and required system tools execute successfully.
      Building these variants needs network access for mise/Node downloads;
      `image.sh` enables it. No image build was performed as packaging validation.
      Rebuild-after-provision: provisioning runs as root (nspawn), so a
      provisioned tree carries root-owned /root and /opt state the
      unprivileged build cannot `rm -rf` (mkosi -f dies wiping the old
      output). Privileged wipe first, then rebuild:
      `sudo rm -rf var/output/<tree>{,.efi,.initrd,.vmlinuz} && sudo btrfs
      subvolume delete var/output/<tree> 2>/dev/null; bin/image.sh <variant>`

      Compression is tool-only: no fleet mount declaration, kernel parameters,
      install/apply lane, or automatic remount is shipped. For an offline target:

          fstab-options --fstab /mnt/target/etc/fstab --mount / --assert compress=zstd:7
          status-fstab-options --compfuzor /path/to/target-policy.json --system /mnt/target/etc/fstab

      These edit/report existing fstab entries, not filesystem or machine
      identity — and on a seedctl-installed target the fstab carries only the
      root and swap lines, so `/` is the line they can reach: the persistent
      machine, home and homed mounts are unit files under
      `/etc/systemd/system/` there, outside these tools' scope. The caller
      chooses mounts and policy. Boot rootflags must be
      arranged separately for the target; nothing remounts or activates a slot.
      `desktop` remains flat btrfs with its existing ESP and first-boot growth
      policy: installing a toolkit does not install a dated-slot layout or
      select a new default. `desktop-tree` remains a portable OS directory.

      Regeneration deliberately does not remove old generated files. When
      updating an existing mkosi config tree, inspect and explicitly retire
      `mkosi.images/disk/mkosi.extra/opt/repart-main/` and the old
      `mkosi.images/{desktop,desktop-tree}/mkosi.postinst` files, or render into
      a fresh directory. `image.sh` refuses these known stale overlays rather
      than deleting them or silently running old code.

      Maintained packaging details and verification limits:
      `doc/mkosi/toolkit.md` in the compfuzor checkout.

      ## intended in-machine additions (not in the clean build)

      The seed is meant to carry more than the OS: the playbooks that build
      or install the rest of the workstation belong in it too.
      `etc/provision/mkosi-desktop` lists them; `provision/mkosi-desktop-tree`
      is its directory-output twin, kept in lockstep, and
      `provision/mkosi-console` lists `mise`, `mise-languages` and `zim`.
      None of these runs when mkosi builds the image, and none runs on first
      boot: no unit in the tree starts provisioning. They run only through
      `machine-install-provision` (`bin/machine-install.ts`), an operator-run
      lane on the builder that execs each playbook inside the built tree with
      systemd-nspawn (no boot), then runs each deployment's `bin/install.sh`
      and a zim import sweep. The clean-build recipe never calls it:
      `seed-clean-build.sh` runs `image.sh desktop-tree`, and
      `seed-clean-install.sh` snapshots that output read-only as `g1-ro`. So
      the clean-built seed is the OS pkgsets plus the shared toolkit, and
      nothing from this list.

      The list, grouped where playbooks share a purpose:

      | addition | playbook | what it is, and what lands |
      |---|---|---|
      | mise | `mise.opt.pb` | the mise deployment: settings, bash activation, the zim channel that loads mise in zsh. Of everything below only the mise *binary* is in the clean tree, put there by the toolkit postinst |
      | mise-languages | `mise-languages.etc.pb` | declares node and rust in mise's global config and installs them: node by major (`26`), rust as a moving tag (`nightly`). The image bakes no language runtimes |
      | mise-pnpm | `mise-pnpm.etc.pb` | pnpm through mise, `PNPM_HOME` and `PATH` carried into shells, a `/usr/local/bin/pnpm` wrapper for non-login execs |
      | atuin | `atuin.opt.pb` | shell-history search: an unpinned mise-registry binary (no Rust toolchain) plus a zim module |
      | block-in-file | `block-in-file.src.pb` | the config-assembly processor that zim, kitty and the keybinding runtime exec; global `/usr/local/bin/block-in-file` |
      | zim | `zim.opt.pb` | the Zim host for zsh: the zimfw release, the house module roster, and the zimrc/zimenv loaders wired into `.zshenv` and `.zshrc`. `zsh`, `git`, `jq` and `ansible` are already baked as `ZIM_HOST_PREREQS` |
      | git, zsh, kitty | `git.etc.pb` `zsh.etc.pb` `kitty.etc.pb` | publication helpers as zim modules; zsh as the default shell with site content; terminal fonts and symbol map (the kitty binary is baked, `WORKSTATION`) |
      | jj-waltz | `jj-waltz.src.pb` | `jw`, the jj workspace manager, from the rektide fork's reseed branch (Rust build). Debian's jujutsu is already baked |
      | opencode | `opencode.src.pb` | the opencode coding agent; its nodejs lane rides mise-pnpm |
      | atgc | `atgc.src.pb` | the ATproto Git Client, a CLI for Tangled repos and pull requests (Rust build) |
      | vit | `vit.src.pb` | vit, caps over ATProto (pnpm link) |
      | hex | `hex.src.pb` | local voice dictation (Rust build, plus a model download at install) |
      | term-preserver | `term-preserver.opt.pb` | PTY proxy and session launcher that keeps terminal titles (Rust build) |
      | umbriel | `umbriel.src.pb` | the Wayland compositor (rektide fork pin), built with meson into `/usr/local`; `meson install` also lands its user units and session file |
      | xdg-desktop-portal-umbriel | `xdg-desktop-portal-umbriel.src.pb` | the ScreenCast/Screenshot portal backend for umbriel plus the GTK share picker; D-Bus activated, no enable step |
      | umbriel user config | `umbriel.etc.pb` | an include chain over the installed system default, and the keybinding consumer host vicinae delivers its chords into; adopted only by its user-scoped installer |
      | vicinae | `vicinae.src.pb` | the native command palette (app search, clipboard history, window switching); cmake build into `/usr/local`, a user unit, a keybinding producer into umbriel |
      | greeter | `noctalia-greeter.src.pb` `noctalia-greeter-dm.etc.pb` | the Noctalia greeter for greetd with its own bundled wlroots compositor, installed under `/usr` (polkit does not normally discover actions under `/usr/local`); the second playbook is the named cutover, writing `/etc/greetd/config.toml` and moving the `display-manager.service` alias from sddm to greetd offline (`systemctl --root=/`) |
      | resolved-mdns, ssh-key | `resolved-mdns.etc.pb` `ssh-key.etc.pb` | policy roles that close the list: fleet mDNS through systemd-resolved, and the operator's `authorized_keys` for root |

      What the clean-built tree carries today is only what the section above
      describes: the public `mise` binary at `/usr/local/bin/mise` and private
      Node under `/opt/compfuzor-toolkit/`, both from the toolkit postinst,
      with the `repart`, `seedctl`, `fstab-options`, `status-fstab-options`,
      `identity.sh` and `bdr-*` commands. `/opt` holds only
      `compfuzor-toolkit`, `compress-tools` and `repart-main`; `/etc/opt` and
      `/usr/local/src` are empty. The pkgsets do give it a graphical session —
      Debian's KDE Plasma, Sway and Weston, with sddm as display manager — and
      the prerequisites named above, but no house desktop, shell host or
      agent tooling. Checked against the 2026-11-26 run
      (`var/builds/run.McTV6g`) by path and against its installed-package
      manifest; its build log has no mention of umbriel, vicinae, greetd,
      noctalia, atuin, pnpm or opencode.

      The one tree that shows the chain having run is the 2026-11-11
      `mkosi-desktop-tree` under the host install's `var/output/`,
      provisioned through that lane. It has umbriel, its portal, vicinae,
      the zim host, the mise toolsets and the greeter, with the
      `display-manager.service` alias on greetd; the sticks deployed on
      2026-11-12 and 2026-11-18 were cut from that line
      (`doc/btrfs/usb-deployment.md`). It predates seedctl, so it has none
      of the toolkit's later commands. It also shows what the lane does and
      does not do, which any wiring has to answer:

      - **Units.** The lane forces `MODULES_BYPASS`, `SYSTEMD_INSTALL_BYPASS`
        and `SYSTEMD_THUNK_BYPASS`, and the second gates unit-file
        generation. Units a build system installs still land (umbriel's, the
        portal's and vicinae's user units), and the greeter cutover writes
        its alias offline, but no compfuzor-authored unit does:
        `opencode.service` and `hex.service` are absent from the 2026-11-11
        tree, and vicinae's unit is installed but not enabled.
      - **User wiring lands in `/root`**, because the lane execs with
        `HOME=/root`, and only through `bin/install.sh` and the zim import
        sweep. The 2026-11-11 tree has the umbriel and kitty deployment
        material and no live `/root/.config/umbriel` or
        `/root/.config/kitty`. A non-root desktop account would need the
        user lanes again.
      - **It is all online.** Git clones, mise toolchains, pnpm, cargo and
        hex's model download all happen at provision time. The clean build
        pins its Debian snapshot and its mise and Node digests; this list
        carries a fork datestamp for umbriel and `jj-waltz`, `main` for
        vicinae and atgc, and the floating declarations in the table.
      - **Size and ownership.** The estimate recorded with the `desktop`
        root sizing is ~2G for in-machine builds, and provisioning runs as
        root, leaving root-owned `/root` and `/opt` state in the output (see
        rebuild-after-provision above).

      Wiring this list into the clean build is intended and is not done.
      Where it belongs is an open question with three candidate homes:

      - **Build time**: a `mkosi.postinst` on `desktop` and `desktop-tree`,
        like the toolkit's. Everything would be in the tree before the
        read-only snapshot, and nothing after the build could forget it.
        Against it: the postinst runs under `mkosi-chroot` with no user
        manager, so user wiring has no home; every build would then depend
        on github, tangled.org and the mise registry; and the rebuild
        problem above gets worse.
      - **First boot**: a unit in the tree that runs the playbooks. It can
        wire the real desktop account and enable user units, and it keeps
        the seed small. Against it: the tree would have to reach the
        compfuzor checkout and go online unattended; a failed run leaves a
        half-built machine with nobody watching; and `ssh-key.etc.pb` bakes
        the operator's root `authorized_keys` where the clean recipe locks
        root and bakes no keys (`RootPassword=hashed:!`).
      - **An operator-run lane**: what exists today, called between
        `image.sh desktop-tree` and the `g1-ro` snapshot. No new mechanism,
        the list already runs, and the result is frozen into the read-only
        parent. Against it: a second command somebody has to remember,
        every limit above, and a provisioned tree that cannot be rebuilt
        unprivileged.

      In none of the three lists. That was an open question until the operator
      decided on 2026-11-27: the Noctalia shell (bar, dock, notifications),
      the shell umbriel pairs with, is wanted, so `noctalia.src.pb` joins the
      intended additions and is not yet wired into any list. The 2026-11-11
      tree has no `noctalia` binary either.

      Nothing was built, provisioned or booted for this section. It rests on
      the two trees, the rendered configs and the playbooks named above.

      ### subsystems under /opt keep their var in place

      Compfuzor's default var family materializes `/var/lib/<NAME>` and
      exposes it as the symlink `DIR/var` → `/var/lib/<NAME>`. On a host
      whose `/var/lib` is persistent the ordinary way that is the right
      default. Under this image it is not: `/opt` is the persistent machine
      store seedctl lays out, while the slot's `/var/lib` is replaced by
      every slot change, so a subsystem that symlinks its var out from
      under `/opt` loses exactly its state across an OS update. The
      recommended mode for a subsystem under `/opt` is var in place —
      `/opt/<name>/var/<data>` inside the deployment — which makes the
      subsystem self-contained and lets its state ride the machine
      sub-volume with everything else of its own. The mode's selector is the
      `VAR` variable; `kube-ca.etc.pb` and `systemd-boot-old.etc.pb` already
      use exactly this spelling:

          VAR: "{{DIR}}/var"

      With `VAR` unset the machinery links out (verified by rendering both
      spellings against `tasks/compfuzor/fs_hierarchy.tasks`: the file lands
      at `DIR/var/data.txt` with `VAR` set, and `DIR/var` is the
      `/var/lib/<NAME>` symlink without it). `/etc/opt` and `/srv`
      deployments on ordinary hosts keep the default. Nothing flips the
      default for opt-type subsystems yet; each playbook states its mode.

      ## pre-solving package dependencies (`bin/depsolve.ts`)

      Each failed `image.sh disk` surfaces exactly ONE apt resolution error
      per multi-minute run. `bin/depsolve.ts` (source: `files/mkosi/depsolve.ts`)
      converges the same answer in seconds without building: it simulates
      `apt-get install` of a subimage's `Packages=` list against a **scratch
      apt root** (`var/cache/depsolve/aptroot/` — suite sources, the apt-cacher
      proxy, and an empty dpkg status = the same fresh-rootfs semantics as the
      mkosi install; indices cache between runs, so rounds are fast).

          bin/depsolve.ts                        # verify disk subimage: clean or findings
          bin/depsolve.ts --fix                  # converge drops; prints the kept list
          bin/depsolve.ts --json                 # machine-readable findings/drops
          bin/depsolve.ts --conf etc/mkosi.images/vps-seed/mkosi.conf
          bin/depsolve.ts resolvconf pipewire-audio      # ad-hoc names / stdin list

      Findings come in two kinds with two DIFFERENT fixes in `vars/pkgs.yaml`
      (never conflate them):

      - **missing** (`E: Unable to locate package X` / no installation
        candidate) — a stale name from an older suite: **RENAME** to the
        current package; dropping it silently loses software.
      - **conflict** (`E: Unable to satisfy dependencies. Reached two
        conflicting assignments`) — the requested set asks for two mutually
        exclusive things (busybox vs busybox-static, resolvconf vs
        systemd-resolved, the pulseaudio daemon vs pipewire-audio):
        **DROP or REPLACE** the losing side. `--fix` drops the first
        explicitly-requested package apt names in its conflict block, which
        handles both the direct and the transitive ("selected because … but
        none installable because …") shapes, and stops for manual resolution
        when that package is protected (`systemd linux-image-amd64 base-files
        bash apt dpkg util-linux mount pipewire pipewire-audio`; extend with
        `--protect`).

      Run it after changing `MKOSI_PKGSETS` or `vars/pkgs.yaml`, **before**
      `image.sh disk`. No root needed (simulate only — no debs download).
      Suite/components/arch/mirror default from `etc/mkosi.conf`
      `[Distribution]` (`--suite`/`--components`/`--arch`/`--mirror`
      override); proxy defaults to this host's apt-cacher (`--proxy ""`
      disables, like `-e APT_PROXY=`); every flag has a `DEPSOLVE_*` env
      fallback. Ported from the `.test-agent/mkosi-desktop/solve.sh`
      prototype that converged the 846-package trixie desktop set.

      ## apt caching

      `APT_PROXY` (default `http://127.0.0.1:3142/` — this host's apt-cacher-rs
      from `apt-cacher-rs.src.pb`) renders `[Build] ProxyUrl=` into
      `etc/mkosi.conf`. ProxyUrl is multiversal in mkosi: one line proxies the
      tools tree **and** every subimage — mkosi passes
      `Acquire::http(s)::Proxy=` to apt and exports `http_proxy`/`https_proxy`
      into the build sandbox (which shares the host netns, so loopback
      reaches the daemon). Build with `-e APT_PROXY=` to drop it for
      portable/offline configs. Watch it work: <http://127.0.0.1:3142/> while
      `image.sh` runs.

      ## mkosi output formats

      `Format=` one of: `directory` (plain tree, fastest to inspect/diff),
      `tar`, `cpio` (initrd), `disk` (GPT block image), `uki` (unified kernel
      image), `esp` (ESP-only disk), `oci` (OCI container image), `sysext`,
      `confext`, `portable`, `addon`, `none` (build-only, no output).

      ## cloning & system identity

      A cloned system shares `machine-id`, ssh host keys, the entropy seed, and
      (for dd'd disks) every fs/partition UUID — two clones on one kernel
      collide. **Build images blank and let each clone self-provision on first
      boot.** Use `seedctl identity plan --root DIR` to review, then arm:

      - `seedctl identity arm --root DIR` — arms the next
        boot of a mounted, offline, writable clone with `uninitialized` in
        `/etc/machine-id`. Clears copied D-Bus ID, SSH host keys, random seed,
        systemd credential secret and journals; leaves login, authorized keys,
        hostname and disk UUIDs unchanged. Boot normally: PID 1 evaluates
        `ConditionFirstBoot=yes` during startup, not via a manually started target.
      - The standalone legacy `identity.sh --first-boot --root DIR` remains
        available. Its separate `--generate` mode can alter block UUIDs and
        resolve the disk backing the root even without `--new`. It is **not**
        a userspace-only initializer and is not exposed through seedctl.

      Derivation: evolved from `pivot-bdr.srv.pb`'s `clone-reset.sh`
      (the in-repo origin of the "truncate machine-id, don't delete" gotcha).

      ## preseed / firstboot model

      mkosi does **not** use d-i preseeds or chroot `policy-rc.d` scripts
      (unlike the legacy `files/multistrap/preseed` / `files/pdebuildx/preseed`
      paths). It installs in a sandbox (services don't start) and provisions via
      **mkosi Credentials** + `systemd-firstboot` on first boot
      (`passwd.plaintext-password.root`, `firstboot.locale`,
      `firstboot.timezone`, `firstboot.hostname`). Our `build.sh` currently bakes
      `--root-password` (not clone-friendly); moving to credentials is part of
      the coming mkosi.conf restructuring.

      ## profiles

      `mkosi --profile` (and `Profiles=`) take a **comma-separated list** — you
      are not limited to one profile at a time.

      ## cutting a bootable USB (UEFI, systemd-boot)

      The `desktop` and `disk` flavors are `Format=disk` GPT images whose ESP
      carries UKIs + systemd-boot (`Bootable=yes`; `Packages=systemd-boot-efi`
      supplies the loader — Debian splits it out of the systemd package).
      Write the raw straight to a stick and boot it under UEFI:

          sudo dd if=var/output/mkosi-desktop.raw of=/dev/sdX bs=4M conv=fsync status=progress

      Sanity-check the ESP first if you like: `sudo systemd-dissect
      --mount --mkdir var/output/mkosi-desktop.raw /mnt/x` then look for
      `EFI/Linux/*.efi` (UKIs) and `loader/` (systemd-boot). Root grows
      into the stick's leftover space on first boot only for the kit layout
      (`GrowFileSystem=yes`); the desktop tier's built-in defs size root to
      content — repartition/resize later if a fuller stick is wanted.

      ## see also

      `particleos.src.pb` — a full ParticleOS immutable image (repo + `mkosi
      -B -f`), a reference for the `mkosi.conf`/`mkosi.images/` layout.

      ## btrfs-native machined path (`bin/machine-install.ts`)

      machined has **no storage engine**: `/var/lib/machines/` is a scanned
      directory, and an OS tree dropped in it *is* a machine image. importd
      (`importctl`) is only a feeder that byte-copies archives/raws into that
      dir — the 9.3G "re-translation" an `import-raw` of a GPT raw pays.
      On this btrfs host the native shapes cost nothing:

      | mechanism | scope | cost |
      |---|---|---|
      | `btrfs subvolume snapshot` | same fs, subvol → subvol | O(1) metadata |
      | `subvol create` + `cp -a --reflink=always` | same fs, any dir | ~zero bytes |
      | `machinectl clone` | machined does the snapshot | O(1) |
      | anything from a GPT raw | cross-fs (raw holds its own btrfs) | full copy |

      Build `Format=directory` images such as `console` and `desktop-tree`
      with `sudo bin/image.sh <variant>`. They do not need repart/loops, but
      need native root for numeric ownership, setuid/setgid bits and file
      capabilities. Rebuild any old rootless or recursively chowned tree.
      `sudo bin/machine-install.ts check-tree SOURCE_DIR` checks the Debian
      metadata sentinels without changing the tree. Only after that, install with
      `sudo bin/machine-install.ts mkosi-console var/output/mkosi-console`;
      scopes are progressive (subvolume + directory now; raw-gpt/oci/tar
      planned). Keep `disk` flavor only when bare metal (GPT/UKI/swap) is
      actually wanted — its contents can never donate extents to the host fs.

      ## parked research threads (do not lose)

      - **avahi → systemd-native mDNS** (`compfuzor-mdns`): hostname/NSS and
        explicit trusted-link baseline is `resolved-mdns.etc.pb`, provisioned
        after vicinae on desktop. No Avahi packages is the target; application
        DNS-SD migrations and dependency/recommendation closure are later work.
        Research: `design/mdns/research0.sol61m.md` in the compfuzor checkout.
      - **post-build compfuzor against built images**: **v0 exists —
        `machine-install-provision` (multi-call `machine-install`)**
        runs the user-mode playbooks (default mise+zim) inside a machine
        via nspawn direct-exec with the host checkout bind-mounted RO;
        ZIM_HOST_PREREQS carries the prereq packages. Open next steps: no nspawn
        (postinst/chroot against a tree), offline/proxy-aware fetches, a
        provision lane in `install.sh`.
      - **build-dep cleanup for in-image src builds** (DECLINED 2026-10-29):
        the idea was a `clean.ts`-style routine to strip build deps after
        src-lane playbooks run inside a machine. Dropped: images should
        stay able to rebuild themselves, and auto-pruning is against
        house rules — release-binary routes (mise, e.g. atuin) keep
        toolchains out where it matters. Nothing shipped ever dropped
        packages; this stays a non-feature.
      - **OCI ⇄ tree interchange**: produce OCI from a btrfs tree, or run an
        OCI, mutate, and commit back a clean/flattened layer (buildah/podman
        commit territory; would let the oci subimage and console tier share
        one lineage).
    ARCH_PKGS:
      - debootstrap
      - debian-archive-keyring
      - apt
  tasks:
    - import_tasks: tasks/compfuzor.includes
