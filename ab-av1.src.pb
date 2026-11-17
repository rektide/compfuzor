# ab-av1 — AV1 encoding tool with fast VMAF sampling & automatic crf calculation.
# https://github.com/alexheretic/ab-av1
#
# Pure Rust CLI: spawns ffmpeg/ffprobe at runtime, no -sys linking at build
# time, so the rust contrib's default build deps (build-essential, pkg-config)
# suffice. Binary name matches TYPE, so the RUST_BIN default (ab-av1) lands.
#
# Cleanup: the rust contrib already owns this. RUST_CLEAN_BUILD opts the
# standard bin/build.sh lane into post-build reclaim (build-cleanup.sh after
# build-rust.sh): keep-bins trim of target/<profile>/{deps,build,incremental,
# examples,tmp,.fingerprint}, other profile dirs, doc and cross-triple bulk.
# Final binaries survive as cargo hardlinks, so the /usr/local/bin/ab-av1
# symlink stays live. Standalone bin/clean-rust.sh [--dry-run|--full] reclaims
# more; --full removes the whole target tree and refuses while GLOBAL_BINS_DIR
# symlinks resolve into it (install with RUST_COPY=true first, or override
# with RUST_CLEAN_FORCE=1). Playbook-time builds never clean (design: the
# reclaim seat has no `run:`); cleanup rides bin/build.sh.
#
# VMAF caveat: Debian ffmpeg builds omit libvmaf (configure lacks it; checked
# ffmpeg 9.0.2-1 — libsvtav1 encoder and native xpsnr filter present, no
# libvmaf filter), so vmaf/crf-search/auto-encode need --xpsnr / --min-xpsnr
# against stock ffmpeg. A libvmaf-enabled ffmpeg in $PATH ahead of /usr/bin
# would restore VMAF scoring.
---
- hosts: all
  vars:
    REPO: https://github.com/alexheretic/ab-av1
    RUST: True
    RUST_BIN: ab-av1
    RUST_CLEAN_BUILD: true
    PKGS:
      - ffmpeg
    README: |
      # ab-av1

      AV1 encoding with fast VMAF/XPSNR sampling and automatic crf calculation,
      built from source with the rust lane. Runtime: ffmpeg (libsvtav1;
      Debian builds ship it). VMAF scoring needs a libvmaf-enabled ffmpeg —
      Debian's lacks it, so use `--xpsnr` / `--min-xpsnr` (native filter) or
      provide a libvmaf ffmpeg ahead of /usr/bin/ffmpeg.

      ## Run / iterate

          # render + build (unprivileged)
          ansible-playbook -i 'localhost,' -c local ab-av1.src.pb

          # privileged install: binary link + apt lane
          sudo bash {{DIR}}/bin/install.sh

          # iterate without side effects
          ansible-playbook -i 'localhost,' -c local ab-av1.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e REPO_BYPASS=True \
            -e BINS_RUN_BYPASS=True

      ## Target cleanup

      `RUST_CLEAN_BUILD` is set: every `bin/build.sh` run trims the target
      tree after building (keep-bins — the installed symlink stays valid).
      `bin/clean-rust.sh` standalone:

          bin/clean-rust.sh --dry-run   # show what keep-bins would remove
          bin/clean-rust.sh             # keep-bins trim
          bin/clean-rust.sh --full      # whole target tree (guarded; needs
                                        # RUST_COPY=true install or
                                        # RUST_CLEAN_FORCE=1)

      Usage: `ab-av1 auto-encode -i vid.mkv --preset 6 --min-xpsnr 95`
  tasks:
    - import_tasks: tasks/compfuzor.includes
