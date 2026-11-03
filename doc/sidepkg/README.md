---
type: Reference
title: Package asks and sysext instances
description: Sidepkg's CONFIG package receiver, recursive per-package Compfuzor deployments, and unpacked extension assembly.
resource: /doc/sidepkg/README.md
status: draft
generated: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-02}
modified: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-03}
sources:
  - resource: opencode://ses_e5f869c74ffeKEpyWHjDtI8mZE
    title: First non-font instance — mise assembled as portable sysext, adoption and pacman-lane overlap assessed
  - resource: opencode://ses_e71b7f925ffeEi3xAOeVlLgp1m
    title: Manager activation/status bins, live status-font verification, and the portable Mono-only Iosevka fold-in
  - resource: opencode://ses_e60735c6fffeDGObvS0A4BCrtU
    title: Implement canonical manager-owned children and safe exposed symlinks
  - resource: opencode://ses_e711270bcffeMTDwGy9SwqUGwq
    title: User selects package instances and literal aliases, then manager-owned /opt storage; parent integrates and verifies the Deck deployments
  - resource: opencode://ses_e61e0c65effeW52F2vDT30ePUK
    title: Delegated package resolver, verifier and extension assembly implementation
  - resource: opencode://ses_e710eec62ffeRUkaxUnJHYWA1o
    title: Deck capability research and follow-up establishing directory extensions and home-backed discovery symlinks
  - resource: /doc/sidepkg/package-surgery0.gpt6a.md
    title: Measured artifact verification, package selection and font staging on Deck
  - resource: /doc/config/README.md
    title: Existing CONFIG assembly and receiver machinery
  - resource: /doc/deck/README.md
    title: Deck persistence and privileged-operation boundaries
---

# Package asks and sysext instances

Operational usage — bins, flags, lifecycle, PATH caveats — lives in the
README deployed with the manager (`/opt/sidepkg-main/README.md`, source:
the `README` var in [`sidepkg.opt.pb`](/sidepkg.opt.pb)). This document
keeps the deeper material: topology decisions, construction and Ansible
concerns, trust mechanics, research receipts and history.

[`sidepkg.opt.pb`](/sidepkg.opt.pb) deploys a manager whose
`bin/assemble-sysext` accepts exact pacman package names or `repository/package`
asks and produces **unpacked systemd extension trees**. It uses
[`sysext.opt.pb`](/sysext.opt.pb) to render an independent Compfuzor instance for
each resolved package. A package changes `INSTANCE`; a version changes the
generation within that instance.

## Names and storage

For the ask `extra-3.9/ttf-hack-nerd`, the default layout is:

```text
/opt/sidepkg-main/
  bin/assemble-sysext
  etc/sidepkg.json
  etc/packages.d/00-playbook.conf
  etc/packages.txt                       # CONFIG-assembled asks
  var/extra-3.9/ttf-hack-nerd -> ../sysext-ttf-hack-nerd/var
  var/sysext-ttf-hack-nerd/               # canonical TYPE=sysext child
    bin/assemble-sysext                    # rebuild via its manager
    etc/package.json
    var/                                  # artifacts, receipts, generations
      current -> generations/.../sysext-ttf-hack-nerd
      generations/.../sysext-ttf-hack-nerd/
        usr/share/fonts/...
        usr/share/licenses/...
        usr/lib/extension-release.d/extension-release.sysext-ttf-hack-nerd

/opt/sysext-ttf-hack-nerd -> /opt/sidepkg-main/var/sysext-ttf-hack-nerd
```

The original ask's slash is retained in the manager's alias path. An unqualified
ask uses `var/ttf-hack-nerd`. Both can identify the same canonical instance;
aliases are not extra payload copies. Package versions and provenance belong in
the build receipts, rather than making a new Compfuzor instance per version.
Canonical child names and literal aliases share `var/`: conflicting asks are
rejected, not renamed. A foreign exposure or an old real `/opt/sysext-*`
directory is a collision; nothing is replaced or migrated automatically.

On Deck, `/opt` is backed by the persistent home/offload filesystem. The optional
systemd discovery link is the only item that needs to live on the small `/var`
partition. Assembly itself does not create it. For packages carrying `/opt`
payload, choose a backing location outside `/opt` before activation; the first
font use case only carries `/usr`.

## Generate and assemble

Generate on an Arch/SteamOS assembly host with a local Compfuzor checkout:

```sh
ansible-playbook -i 'localhost,' -c local sidepkg.opt.pb \
  -e '{"SIDEPKG_PACKAGES":["extra-3.9/ttf-hack-nerd"]}'

/opt/sidepkg-main/bin/assemble-sysext --help
/opt/sidepkg-main/bin/assemble-sysext extra-3.9/ttf-hack-nerd
```

`--plan` resolves asks and reports canonical and exposed paths without downloading
or rendering instances. For a selected
font variant, quote the member pattern so the shell does not expand it:

```sh
/opt/sidepkg-main/bin/assemble-sysext --portable-data \
  --include 'usr/share/fonts/TTF/HackNerdFontMono-*.ttf' \
  extra-3.9/ttf-hack-nerd
```

License files under `usr/share/licenses/` are always retained. The initial
extractor accepts regular files and directories under `usr/` and `opt/`;
symlinks, hardlinks, special files and other payload roots fail explicitly.
It does not silently discard unsupported package content, even with selection.
Artifact resolution reads existing sync databases in configured repository order
and uses the first configured server. It does not refresh system databases or
rotate through mirrors. Groups, virtual providers and version expressions are
not package asks; choose an exact package or `repository/package`.

Directory permissions still apply. The runtime never invokes sudo. On Deck,
use the established writable `/opt` bind and typed `BECOME: false`; elevated
commands belong in the operator's terminal. Generate-only commands do not
install missing tools.

`SIDEPKG_INSTANCES_ROOT` defaults to the manager's `DIR/var`;
`SIDEPKG_EXPOSURE_ROOT` defaults to `OPTS_DIR` (`/opt`). The corresponding
assembly overrides are `--instances-root` and `--exposure-root`. Recursive
rendering receives the canonical `DIR` explicitly; standalone `sysext.opt.pb`
uses the same defaults and checks the exposure before rendering. A correct link
is idempotent, including when dangling. Historical scratch deployments and
previous layouts remain untouched; changing layout does not change the digest
of identical payload inputs, but no old generations are automatically moved.
`SIDEPKG_COMPFUZOR_ROOT` defaults to the generating checkout's `playbook_dir`.
**For remote generation, set it to the checkout on the target**, not the
controller's checkout. The assembler uses that checkout and its `ansible.cfg` to
invoke `sysext.opt.pb` through the local connector, passing the resolved package
name as `INSTANCE`. Ansible and the updated companion playbook must be available
on the assembly machine.

Normal Deck deployments use `/opt/sidepkg-main` and its `/opt/sysext-*` exposure
links, relying on the existing bind mounts for persistence. The earlier
`~/sysext` scratch tree was removed on 2026-11-03 after its textual receipts
were archived under
`/opt/sidepkg-main/var/.sidepkg/research-receipts/20261102-sysext/`.

## CONFIG enumerates the asks

`SIDEPKG_PACKAGES` seeds `etc/packages.d/00-playbook.conf`; each line is one
package ask. Ordinary `.conf` drop-ins add asks, with blank lines and `#` comments
permitted. Re-rendering replaces the playbook-owned seed and preserves other
contributions.

Removing an ask does not delete its existing instance, generations or aliases.
Retirement is explicit.

```sh
# Reassemble the list only:
/opt/sidepkg-main/bin/config-assemble.sh --context canonical packages

# Reassemble the list, then mint all declared package instances:
/opt/sidepkg-main/bin/assemble-sysext
```

The named `packages` input is a normal CONFIG remote receiver; see
[CONFIG's consumer toolkit](/doc/config/consumer-toolkit.md). CONFIG owns list
assembly; sidepkg owns package interpretation and extension construction.

The user-selected recursion is **declared asks becoming instances**. Pacman
dependencies are recorded but not recursively deployed. Package scripts and
hooks are not executed. Rendering the companion playbook alone generates its
deployment shell, not an archive download or extension build.

## Assembly and activation are separate

Assembly resolves the selected artifact, verifies it against the configured
trusted keyring, extracts the chosen payload and supplies extension-release
metadata. Completed generations are retained. Updating `var/current` does not
change an already mounted sysext; refresh is a separate operation.

After inspecting the manifest and existing systemd extensions, the operator can
register an assembled instance:

```sh
sudo mkdir -p /var/lib/extensions
sudo ln -s /opt/sysext-ttf-hack-nerd/var/current \
  /var/lib/extensions/sysext-ttf-hack-nerd
sudo systemd-sysext refresh
```

The `ln` command deliberately does not replace an existing discovery entry.
Refresh considers **all** discovered extensions. No service enablement, reboot,
font-cache rebuild or Rio restart is performed by the builder. Those remain
separate runtime verification/activation steps.

Two manager bins turn those separate steps into explicit verbs:

- `bin/install-sysext [PACKAGE...]` — registers canonical instances'
  `var/current` as `/var/lib/extensions` discovery links (skipping existing
  entries loudly), then runs one `systemd-sysext refresh`. Sudo, deliberate
  activation, manager-level: no per-instance installer exists.
- `bin/status-font [--sandbox FLATPAK-ID] [FAMILY...]` — read-only report:
  per instance, completed generation / registration / merge state; for each
  named family, exact fontconfig face counts (`fc-list :family=…`) on the
  host and, with `--sandbox`, inside a flatpak's font view — the
  `/run/host/fonts` exposure check (e.g. `--sandbox com.rioterm.Rio`).

Default sysext merging makes the affected hierarchy read-only. A `/usr`-only
extension leaves `/opt` untouched, but ordinary package installation into `/usr`
requires coordinating unmerge/refresh. A read-only overlay does not freeze a
writable backing directory; publish under appropriate ownership before using
the build as system content.

Fonts avoid many executable-package obligations, but even a successful general
package assembly does not establish dependency satisfaction, host-file collision
freedom, scriptlet effects or ABI compatibility. Host-specific release matching
is the default; claiming host-independent data is explicit.

## Evidence and related work

### Current instances on Deck — 2026-11-03

| Instance | Location and state |
|---|---|
| Hack Mono example | Canonical child `/opt/sidepkg-main/var/sysext-ttf-hack-nerd`, exposed at `/opt/sysext-ttf-hack-nerd`; portable-data Mono generation verified as above. Not registered or merged. |
| Iosevka Term full | Manager-owned canonical child `/opt/sidepkg-main/var/sysext-ttf-iosevkaterm-nerd`, portable-data (`ID=_any`) **full-family** generation: all 81 TTFs (default, Mono and Propo variants, every style) plus license, 82 files, 1,086,061,745 bytes — folded in 2026-11-03 from the retired legacy-layout real directory; an interim Mono-only generation (5 files, ~51 MB) remains retained under `var/generations/` but is not `current`. Not registered or merged. |
| mise (first non-font) | Canonical child `/opt/sidepkg-main/var/sysext-mise`, exposed at `/opt/sysext-mise`; full `extra-3.9/mise` `2026.7.10-1` payload — 13 files, 87,290,740 bytes: `/usr/bin/mise` (stripped ELF, runs from the staged tree), bash/zsh/fish completions, man page, seven docs, license — portable-data (`ID=_any`), fully trusted Valve signer, generation `89e34e84ebe0f95e89276fb113807e93`. Assembled 2026-11-03; not registered or merged. |

The mise instance extends the lane from data payloads to executables. The Arch
package is one dynamically linked binary whose libraries (lua 5.1, bz2, zstd,
openssl, glibc — verified by running `ldd` against the base image) all resolve
in SteamOS `/usr`, so it rides across updates as portable data; the residual
portable risk is a future image dropping one of those sonames, which breaks
mise at exec until a rebuild — the host-pinned default exists for operators who
want that gate enforced per image. Adoption is the merged `/usr`: after
registration and refresh, the extension provides `/usr/bin/mise` system-wide —
no shims, no `~/.local/bin`, update-surviving. Measured overlap on 2026-11-03:
pacman already owned `mise 2026.7.10-1` in base `/usr`, byte-identical to the
staged payload, so the extension shadows an existing install rather than
filling an absence; `steamdeck-pacman.srv.pb`'s package list still names `mise`
and should drop it after registration (with a deliberate `pacman -R mise` first
if single ownership is wanted), because a pacman lane re-run writing into a
read-only merged `/usr` fails, and OS updates re-diverge the two owners.
`mise use` installs keep landing in `~/.local/share/mise/installs` on the
offload partition, untouched by the `/usr` overlay.

The current full-family portable generation replaced an earlier host-pinned
full-family build (and, briefly, an interim Mono-only generation) on
2026-11-03; the following verification narrative describes the retired
legacy full-family build (kept as history — the same verification applies
to the current generation, re-trusted against the same Valve signer).

The legacy instance was a complete `extra-3.9/ttf-iosevkaterm-nerd`
`3.4.0-2` build: 82 payload files (81 TTFs plus license) totaling
1,086,061,745 bytes, about 1.2 GiB on disk. Its manifest records the fully
trusted Valve signer, no executed scriptlets and no installed dependencies; a
2026-11-03 recheck verified every file's size and SHA-256 with zero mismatches.
`fc-scan` identifies the expected IosevkaTerm Nerd Font, Mono and Propo
families. Its release metadata is pinned to this host
(`ID=steamos`, `VERSION_ID=3.9.5`, `ARCHITECTURE=x86-64`), so a SteamOS version
bump makes this generation ineligible at the next merge unless it is rebuilt or
relabelled deliberately.

This is assembly, not installation or activation: no Iosevka package is
installed under `/usr`, host `fc-list` shows no Iosevka/Nerd family, and the Rio
configuration contains no explicit font-family setting. The font becomes
visible only after operator registration and `systemd-sysext refresh`; Rio then
needs a configuration choice or restart to use it.

The Iosevka instance predates the manager-owned topology: it is a real
`/opt/sysext-*` directory rather than an exposure symlink to a child under the
manager's `var/`. It remains usable as an extension tree, but the current
manager will not automatically adopt or migrate it; folding it into the new
layout is a deliberate move. The full package carries all three IosevkaTerm
variants (default, Mono, Propo) in every style. A terminal-only future build
could select just `IosevkaTermNerdFontMono-{Regular,Bold,Italic,BoldItalic}.ttf`
and reduce the payload from roughly a gibibyte to tens of megabytes.

### Verified in-place on Deck — 2026-11-03

The manager and Hack Mono example now live on the existing `/opt` bind
(`/dev/nvme0n1p8[/.steamos/offload/opt]`, ext4, read-write). The real package
deployment is `/opt/sidepkg-main/var/sysext-ttf-hack-nerd`; the normal exposure
`/opt/sysext-ttf-hack-nerd` is a symlink to it. The literal ask alias
`/opt/sidepkg-main/var/extra-3.9/ttf-hack-nerd` resolves to its `var/`.

The generated manager assembled `extra-3.9/ttf-hack-nerd` with the portable-data
Mono selection above. Verification checked the exposure and alias targets,
five payload files totaling 10,699,208 bytes, every manifest file hash and the
fully trusted Valve signature. Running the child's `bin/assemble-sysext --plan`
through its `/opt/sysext-ttf-hack-nerd` exposure works and reports reuse of the
current generation. Its digest remains `3f59f23af5bcf920782cc0307173eb0d`, matching
the earlier scratch build: changing the deployment home did not change payload
identity. `fc-scan` again identifies the four Hack Nerd Font Mono styles.

Recursive rendering uses the normal Deck checkout `/home/deck/src/compfuzor`.
Only the sidepkg-owned source files were updated there; the existing manager's
empty package-ask seed was preserved. The sample package was selected explicitly
on the CLI. No production path depends on the removed `~/sysext` scratch tree.

Receipts and predecessor backups are on Deck under
`/opt/sidepkg-main/var/.sidepkg/deploy-receipts/20261103-layout/`:
`manager-before.tar`, `source-before.tar`, `before.sha256`, `opt-mount.txt`,
`deploy-deck.sh`, `render-vars.json`, `render.log`, `plan.json`, `assemble.log`,
`exposed-plan.json`, `verification.json`, and `fc-scan.txt`. Generation and
assembly ran as `deck`, with no sudo, package installation, extension
registration or merge. The existing `/opt` permissions were sufficient.

### Historical scratch verification on Deck — 2026-11-02

This predates the canonical-child topology above. The actual generated manager
was exercised at `~/sysext/sidepkg-prototype/opt/sidepkg-main`, with its
recursive Compfuzor source snapshot at
`~/sysext/sidepkg-prototype/compfuzor`. That scratch tree was removed after the
receipts below were archived.

- No-argument invocation assembled the CONFIG ask `extra-3.9/ttf-hack-nerd`.
  The real local Ansible connector rendered `sysext.opt.pb` with
  `INSTANCE=ttf-hack-nerd`; the builder then downloaded and verified version
  `3.4.0-2`, staging all 12 fonts plus license (32,245,724 bytes).
- A second invocation with `--portable-data` and the Mono include pattern above
  used the unqualified ask `ttf-hack-nerd`. It reused the archive, reverified its
  signature and produced four Mono styles plus license (10,699,208 bytes).
- Both literal ask aliases resolve to the same child's `var/`. Both complete
  generations remain; `current` selects the Mono generation. Every staged file's
  size and SHA-256 matches its manifest, and `fc-scan` identifies the four styles.
- GPG reported fully trusted signer
  `889B5EBDDD505A683621900DAF1D2199EF0A3CCF` (the Valve package builder).
- The Mono extension's release metadata is `ID=_any` and
  `ARCHITECTURE=x86-64`. A read-only plan reports that identical inputs would
  reuse this generation.
- Deck's actual `systemd-sysext --root=... list` recognizes an isolated copy as
  `sysext-ttf-hack-nerd`, type `directory`. This proves discovery, not merging.
  The copy is necessary because `--root` confines absolute symlink resolution
  to the alternate root; a link to the original `/home/...` path outside that
  alternate root was not discovered.

Receipts archived on Deck under
`/opt/sidepkg-main/var/.sidepkg/research-receipts/20261102-sysext/`
(textual set only; the duplicated source snapshot and font payloads were not
retained): `render-deck.sh`, `assemble-deck.sh`, `render-vars.json`,
`render.log`, `config.log`, `plan.json`, `assemble-full.log`,
`assemble-mono.log`, `plan-reuse.json`, `verification.json`, `fc-scan.txt`,
and `discovery.json`, plus `archive.sha256`. Full generation:
`cba16e1c7f7581c25300dcd29b7ab83a`; Mono generation:
`3f59f23af5bcf920782cc0307173eb0d`.

The existing Deck Ansible wrapper could not run because `uvx` was missing.
The scratch scripts select an already-installed Ansible 2.19.2 executable from
its UV cache through PATH; its exact path is recorded in those scripts. No tools
were installed and no system configuration was changed. The playbooks preserve
the invoking PATH, adding the known Deck Node location ahead of it.

This live test exposed XZ-compressed `holo`/`jupiter` databases alongside
gzip-compressed Arch-mirror databases. The helper now detects these formats by
content while streaming. Local verification passed **74 core tests**, scoped
format/lint, repository typechecking, both playbook syntax checks, the actual
manager/CONFIG/child render integration fixture and document checks.

### Connections

- [Package surgery research](/doc/sidepkg/package-surgery0.gpt6a.md) establishes
  the verified Hack font artifact and explains cached URLs, signatures and the
  difference between package dependencies and build-environment metadata.
- [Deck guide](/doc/deck/README.md) owns the persistence and operator privilege
  model. Native extension research receipts are archived on Deck under
  `/opt/sidepkg-main/var/.sidepkg/research-receipts/20261102-sysext/`
  (`report.md`, `report0.md`, `transcript.txt`, `probe.sh`).
- [CONFIG](/doc/config/README.md) owns the declaration/assembly/runtime interface
  reused for package asks; no new package-list registry is introduced here.
- [`tests/integration/sidepkg.test.py`](/tests/integration/sidepkg.test.py)
  exercises the actual manager and child playbooks with scratch roots and the
  CONFIG receiver. Core runtime tests are under `tests/sidepkg/`.

Live merge, host/Rio font visibility, boot activation and OS-update recovery are
distinct from builder verification and have not been established by these
playbook changes.

Run the focused checks from the checkout:

```sh
pnpm test:sidepkg
pnpm check:sidepkg
pnpm check:type
python3 tests/integration/sidepkg.test.py
ansible-playbook sidepkg.opt.pb --syntax-check
ansible-playbook sysext.opt.pb --syntax-check
```
