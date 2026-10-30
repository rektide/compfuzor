---
# sidepkg — side-load arch packages into /opt instead of their regular
# /usr destination, then crudely push the payload files into place.
# Fonts first: arch font packages die with /usr on every SteamOS update,
# while {{DIR}} (offload-backed /opt) survives. Generalizing beyond fonts
# is hoped for later, but fonts are the forgiving case (data files +
# fontconfig visibility, no linker/runtime paths).
#
# STUB — deployed skeleton only. The bin bodies are scaffolded TypeScript
# (node:util parseArgs) with the real work deliberately unimplemented:
# a sol pass works the scripting out ON the target against this rendered
# tree, then the result is folded back into this playbook. Intended split:
#
#   build-sidepkg   fetch package(s) (pacman -Sp/-Sw) into cache/, extract
#                   each .pkg.tar.zst payload into store/<pkg>/ (it is a
#                   tar; bsdtar -xf). No root needed in principle.
#   install-sidepkg push selected payload files from store/ into place.
#                   For fonts the exposure mechanism is the open question:
#                   /usr/local/share/fonts symlinks vs a fontconfig conf
#                   dir entry — and whatever survives the flatpak
#                   /run/host/fonts filter, since flatpaked rio only sees
#                   what that bind exposes.
#
# Long-term shape: FONTS selection (family names) resolved through
# vars/fonts.yaml FONTS_CATALOG (name/arch/deb) feeds the package list
# here, replacing the raw pacman-name entries steamdeck-pacman carries
# today (fonts then leave the dying-/usr lane entirely).
- hosts: all
  vars:
    TYPE: sidepkg
    INSTANCE: main
    # Deck: node exists only at the mise path (kanata-deck precedent);
    # workhorse ignores the missing prefix — PATH falls through.
    ENV:
      PATH: /home/deck/.local/share/mise/installs/node/26.8.2/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
    BINS:
      - name: build-sidepkg.ts
        run: false
        content: |
          #!/usr/bin/env node
          /**
           * build-sidepkg — fetch arch package(s) and extract payloads
           * into {{DIR}}/store/<pkg>/. STUB: scaffolding only; a sol pass
           * implements this on the target.
           *
           * usage: build-sidepkg [--root DIR] PKG [PKG...]
           * exit: 0 ok, 1 failure, 2 usage
           */
          import { parseArgs } from "node:util";

          const { values, positionals } = parseArgs({
            allowPositionals: true,
            args: process.argv.slice(2),
            options: {
              root: { type: "string", default: "{{DIR}}" },
              help: { type: "boolean", short: "h" },
            },
          });
          if (values.help || positionals.length === 0) {
            console.error("usage: build-sidepkg [--root DIR] PKG [PKG...]");
            process.exit(2);
          }
          console.error("build-sidepkg: stub — not implemented yet");
          process.exit(1);
      - name: install-sidepkg.ts
        run: false
        content: |
          #!/usr/bin/env node
          /**
           * install-sidepkg — push store/<pkg>/ payload files into place
           * (fonts: into fontconfig visibility; mechanism TBD on-target).
           * STUB: scaffolding only; a sol pass implements this on the
           * target and records the chosen exposure mechanism here.
           *
           * usage: install-sidepkg [--root DIR] [PKG...]
           * exit: 0 ok, 1 failure, 2 usage
           */
          import { parseArgs } from "node:util";

          const { values, positionals } = parseArgs({
            allowPositionals: true,
            args: process.argv.slice(2),
            options: {
              root: { type: "string", default: "{{DIR}}" },
              "dry-run": { type: "boolean", short: "n" },
              help: { type: "boolean", short: "h" },
            },
          });
          if (values.help) {
            console.error("usage: install-sidepkg [--root DIR] [-n] [PKG...]");
            process.exit(0);
          }
          console.error("install-sidepkg: stub — not implemented yet");
          process.exit(1);
  tasks:
    - import_tasks: tasks/compfuzor.includes
