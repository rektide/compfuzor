---
type: Research
title: Pacman font artifacts and narrow payload staging on Deck
description: Measured sudo-free artifact resolution, trusted signature verification, font selection, storage costs, and a proposed sidepkg build boundary.
resource: /doc/sidepkg/package-surgery0.gpt6a.md
status: draft
generated: {by: 'model:openai/gpt-6-astra#medium', at: 2026-10-30}
modified: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-02}
sources:
  - resource: opencode://ses_e710c38cdffeNQ76fzzbBHyD8g
    title: Independent Deck package research, safe scratch experiments, and this learning document
  - resource: opencode://ses_e711270bcffeMTDwGy9SwqUGwq
    title: Parent commission, operator-supplied host facts, and subsequent link to the implemented package-instance workflow
  - resource: /doc/deck/README.md
    title: Existing host persistence and recovery account, with older version facts
  - resource: /sidepkg.opt.pb
    title: Current build/install stub and proposed catalog interface
  - resource: /steamdeck-pacman.srv.pb
    title: Fonts removed from the update-wiped system package lane
  - resource: /nerd-fonts.opt.pb
    title: Earlier release-tar font installation and cache update precedent
  - resource: /fonts.pb
    title: Historical download-and-symlink font playbook
  - resource: file:///home/rektide/src/rekon/refs/sources.md
    title: Native session provenance and measured evidence practice
---

# Pacman font artifacts and narrow payload staging on Deck

## Recommendation

Build an **authenticated, explicitly selected font payload tree**, retaining
`usr/share/fonts/...` and package licenses. Treat it as input to the future sysext
builder. Do not model this as relocating an installed pacman package. The measured
Hack Mono example needs only **10,699,208 payload bytes** and no package runtime
dependencies; its archive is 2,926,223 bytes. Full Iosevka is over 1 GB unpacked.

The work below ran as `deck`, through `ssh -o BatchMode=yes deck`, on
2026-10-30 around 18:35–18:40 EDT. All created remote state is under
`/home/deck/pac-explore/astra-package/`. No installation, hooks, sudo, merge,
font-cache update, service/config change, or user-font-directory write was made.
System package configuration, databases, keyrings, and cache were only read.
This proves artifact handling and font parsing, **not host or Rio visibility**.

Operator-supplied current facts supersede older versions in the
[Deck guide](/doc/deck/README.md): SteamOS 3.9.5 holo, kernel
7.2.7-valve2-2, systemd 261; `/usr` is replaced by RAUC A/B updates;
`/var` is 230 MB persistent and `/home` is 939 GB persistent, with home-offload
backing `/opt`, `/srv`, `/usr/local`, and `/etc/opt`. The operator's broader
pacman-DB persistence warning remains important, but **this run's configured
DBPath was `/usr/lib/holo/pacmandb` on the root btrfs filesystem**, not
`/var/lib/pacman` (absent). Do not infer paths or persistence from generic Arch
defaults. Neither installed-package records nor cached artifacts prove that
files currently exist in `/usr`.

## Evidence and reproduction map

Remote paths below are on **deck**, not the controller. The numbered transcripts
retain shell tracing, command output, and errors:

| File under `~/pac-explore/astra-package/` | Evidence |
|---|---|
| `01-environment.txt` | Pacman/config/repos/keyring/tools; font size comparison; first `-Sp` |
| `02-metadata.txt` | Effective paths/policy; DB timestamps; raw Hack/Iosevka metadata; mirror HEAD |
| `03-artifact.txt` | Download, hash, archive members, metadata, successful GPG verification, hooks |
| `04-freshness.txt` | Mirror DB download/hash equality; embedded/detached signature equality |
| `05-staging.txt` | Extraction totals, font identity, manifest, disk usage, license text, pacman help |
| `06-final-checks.txt` | Tool versions, cache inventory, backing mounts, MTREE hash verification |
| `07-font-state.txt` | No queried Nerd packages installed; fontconfig query; dependency/cache pitfall |
| `08-isolated-query.txt` | Scratch-only DB/cache/config query returning remote dependency URLs |

Retained artifacts include `ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst` and `.sig`,
`extra-3.9.db`, `hack-desc`, `metadata.sig`, `PKGINFO`, `BUILDINFO`, `MTREE`,
`members.txt`, `members-long.txt`, `keyring-source.sha256`, `verify-home/`,
`stage.py`, `stage-manifest.json`, and `stage-hack-mono/`. `stage.py` is the exact
research extractor and can be read with:

```sh
ssh -o BatchMode=yes deck 'cat ~/pac-explore/astra-package/stage.py'
```

It intentionally refuses to overwrite its existing staging directory. Reproduce
in a new private scratch directory with the verified artifact and script; do not
delete the receipt merely to rerun. Its local scratch source is
`.test-agent/pac-explore/stage.py`; durable numerical findings are recorded here.

## Resolution, repositories, and freshness

Measured tools: pacman 7.1.0 / libalpm 16.0.1; bsdtar/libarchive 3.8.8;
zstd 1.5.7; fontconfig 2.18.2. `curl`, `gpg`, `gpgv`, `python3`, and `fc-scan`
are available. Effective configuration:

- DBPath `/usr/lib/holo/pacmandb`; cache `/var/cache/pacman/pkg/`.
- Cache is a home-offload ext4 bind. Existing cache includes IosevkaTerm and
  Nerd Symbols artifacts; those files were not modified or reused in staging.
- Repo precedence: `jupiter-3.9`, `holo-3.9`, `core-3.9`, `extra-3.9`,
  `multilib-3.9`. First repository wins for a same-name package even if its
  version is older. Use `extra-3.9/ttf-hack-nerd` to make selection explicit.
- Server template:
  `https://steamdeck-packages.steamos.cloud/archlinux-mirror/$repo/os/$arch`.
  Host repository architecture is x86_64; this font artifact architecture is `any`.

Read-only queries actually run:

```sh
pacman-conf DBPath CacheDir GPGDir SigLevel
pacman-conf --repo-list
pacman -Si ttf-iosevka-nerd ttf-hack-nerd ttf-jetbrains-mono-nerd
pacman -Sp --print-format '%r %n %v %a %s %l' extra-3.9/ttf-hack-nerd
bsdtar -xOf /usr/lib/holo/pacmandb/sync/extra-3.9.db \
  ttf-hack-nerd-3.4.0-2/desc
```

`-Sp` worked without root or DB refresh. It prints a transaction selection, not
necessarily one archive. The Symbols package returned **two rows**: itself and
`ttf-nerd-fonts-symbols-common`. Already satisfied dependencies can disappear
from host-based resolution; a surviving installed DB can therefore mislead a
self-contained builder. `--needed` can also omit a requested installed target.
Do not depend on installed-package satisfaction for payload selection.

**Important measured trap:** cached Symbols artifacts yielded `file:///...`
URLs and `%s = 0`. `%s` here is download size needed for the transaction, not a
reliable artifact size. Read raw `%CSIZE%` and `%ISIZE%` from repo metadata;
check actual downloaded file length. Never pass a multiline result as one URL,
split on shell whitespace, or execute formatted output as shell. Parse records,
require the expected repo/name/version/arch set, and pass individual URLs as
quoted argv. Avoid group/provider ambiguity (`nerd-fonts`, `ttf-font-nerd`).
Inspect conflicts/replaces even though no pacman transaction will enforce them.

The local `extra-3.9.db` mtime was 2026-08-24 21:30:24 UTC, but the mirror
served exactly the same date, 11,598,372-byte length, and SHA-256:
`f62d88fd6429cee465a2ce1b376e3797293d099cecac52f8afc10fac47c1484c`.
Thus it is old by calendar, **not stale relative to the configured mirror at
measurement time**. Local core/multilib shared that date; jupiter/holo were
October 23. Only extra's remote content equality was tested. This says nothing
about current upstream Arch packages; changing to upstream Arch is a separate
repository decision.

### Scratch-only metadata mode

No `-Sy`, `-S` installation, or `-Sw` was used. Download the `.db` with curl
into scratch, then inspect it or point a print-only pacman query there. The
measured isolated configuration contained only:

```ini
[options]
Architecture = x86_64
SigLevel = Required DatabaseOptional
[extra-3.9]
Server = https://steamdeck-packages.steamos.cloud/archlinux-mirror/$repo/os/$arch
```

After placing the downloaded DB at `isolated-db/sync/extra-3.9.db` and creating
an empty `empty-cache/`, this succeeded:

```sh
pacman --config "$PWD/isolated.conf" --dbpath "$PWD/isolated-db" \
  --cachedir "$PWD/empty-cache" -Sp \
  --print-format '%r %n %v %a %s %l' extra-3.9/ttf-nerd-fonts-symbols
```

It returned HTTPS URLs and sizes 7,515 and 1,235,814 bytes for common and
Symbols respectively. No empty local installed DB was populated by hand.
For general dependency resolution, copy/download all required repository DBs
and preserve deliberate precedence; this one-repo fixture proves only its
successful font query. Downloading a DB is not authenticating it. If policy
requires a DB signature, fetch and validate that too; no DB signature was
verified in this experiment.

## Representative artifact and authentication

| Property | Hack example | Iosevka comparison (not downloaded) |
|---|---|---|
| Repository | extra-3.9 | extra-3.9 |
| Name/version | ttf-hack-nerd / 3.4.0-2 | ttf-iosevka-nerd / 3.4.0-2 |
| Artifact architecture | any | any |
| Metadata compressed bytes | 2,926,223 | 95,564,741 |
| Metadata installed bytes | 32,245,724 | 1,086,218,477 |
| Runtime dependencies | none | none |
| Package base | nerd-fonts | nerd-fonts |

Both come from the same split package base, but are independently downloadable
packages. `.BUILDINFO` build-environment packages are not runtime dependencies.
Hack provides regular, Mono, and Propo variants, four styles each. It is a useful
terminal-family experiment at a fraction of Iosevka's download and disk cost.
Selective extraction of Iosevka would reduce staged storage but still normally
requires downloading its complete compressed archive.

Exact downloaded URL:

```text
https://steamdeck-packages.steamos.cloud/archlinux-mirror/extra-3.9/os/x86_64/ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst
```

Measured artifact SHA-256 (also matches repo metadata):
`e3574a7e2d962fa0c219384650405a975af08bf685ca9ec1b271aca8d34bda67`.
Detached `.sig` is 566 bytes; it is byte-identical to decoded `%PGPSIG%` from
the DB. These checks bind bytes, but a URL or checksum alone does not establish
publisher authenticity.

Effective pacman policy is PackageRequired/PackageTrustedOnly and
DatabaseOptional/DatabaseTrustedOnly; `LocalFileSigLevel = Optional` also appears
in config. Do not inherit that local-file exception for a download builder.
Pacman's `Validated By: SHA-256 Sum Signature` is metadata, not proof that our
new download has been verified.

The system keyring directory was readable but root-owned. Installed DB reports
`archlinux-keyring 20260707.1-1`, `holo-keyring 20250801-2`; shipped public
keyring files also exist. The configured public ring/trust DB had October 30
mtimes. These dates are provenance, not a guarantee of current revocations.
We copied only public ring and trust DB into private scratch:

```sh
mkdir -m700 verify-home
cp /etc/pacman.d/gnupg/pubring.gpg /etc/pacman.d/gnupg/trustdb.gpg verify-home/
sha256sum /etc/pacman.d/gnupg/pubring.gpg /etc/pacman.d/gnupg/trustdb.gpg \
  > keyring-source.sha256
gpg --homedir "$PWD/verify-home" --no-options --batch \
  --no-auto-key-retrieve --no-auto-check-trustdb --status-fd 1 \
  --verify ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst.sig \
  ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst
```

Measured result: exit 0, `GOODSIG`, `VALIDSIG`, and `TRUST_FULLY`; signer
fingerprint **889B5EBDDD505A683621900DAF1D2199EF0A3CCF**, identity
`GitLab CI Package Builder <ci-package-builder-1@steamos.cloud>`, signature time
2026-07-27 18:46:19 EDT. The metadata names original packager T.J. Townsend and
January 26 build time; neither is the signer identity.

Future verification should consume an explicitly trusted, versioned public
keyring/trust snapshot, permitting scratch writes only. Capture fingerprint,
signature status, trust status, keyring hashes and validation time; reject absent,
bad, revoked, expired, or insufficiently trusted signatures. GPG's successful
exit alone does not imply trusted ownership. `gpgv` with a curated keyring can
verify against its accepted key set, but treating every key in a distribution
keyring as directly trusted would bypass the existing certification/trust model.
Unknown keys require deliberate trusted-keyring maintenance, not automatic
keyserver retrieval or `TrustAll`. This experiment verifies against the Deck's
current trust state; it does not independently audit that state's origins.

## Payload inspection and safe selection

Useful on-box inspection commands, executed without scriptlets:

```sh
bsdtar -tf "$file"
bsdtar -tvf "$file"
bsdtar -xOf "$file" .PKGINFO
bsdtar -xOf "$file" .BUILDINFO
bsdtar -xOf "$file" .MTREE | gzip -dc
```

This archive has `.PKGINFO`, `.BUILDINFO`, gzipped `.MTREE`, 12 TTF files,
one `usr/share/licenses/ttf-hack-nerd/LICENSE.md`, and directory entries.
**No `.INSTALL`**, links, or special files. `.PKGINFO` declares
`xdata = pkgtype=split`, `arch = any`, no `depend`, and MIT/Bitstream-Vera
licenses. `.MTREE` records paths, modes, times and hashes. The five staged file
hashes were independently compared with its entries and all matched.

For this known verified artifact, `stage.py` decompresses the 32,276,480-byte tar
stream in memory, reads members using Python tarfile, validates every member,
then writes selected regular files manually (never `extractall`). It rejects
absolute paths, `..`, backslashes, normalized duplicate names, symlinks,
hardlinks, special entries, and special mode bits. It creates a new private
stage root, writes files exclusively, normalizes file modes to 0644, and emits
SHA-256/size/path/mode rows in `stage-manifest.json`. Parents are directories,
created within that private root; no archived link can redirect a write.

This fixture is intentionally not a general untrusted-archive implementation.
A production streaming implementation must also bound compressed/uncompressed
bytes, entry count and path length, reject ambiguous/noncanonical names and
file-vs-directory collisions, use race-resistant no-follow/exclusive writes,
and avoid restoring ownership, capabilities, xattrs, ACLs, device nodes, or
privileged modes. Signature validity does not replace extraction containment.
Do not use `bsdtar -P`, extract into a pre-existing shared tree, or follow a
package's links outside the staging root. Merely excluding `../` text is not
sufficient. Run parsers unprivileged and retain a failure without publishing a
partial output.

The **exact allowlist in this experiment** selects four regular
`usr/share/fonts/TTF/HackNerdFontMono-*.ttf` entries and the package's license.
A future policy should select explicit reviewed member paths, font types, and
variant/styles; treat other fonts/config/binaries as unselected pending review.
Preserve license/notice files even when keeping only some styles. Shared-license
dependencies need an explicit resolution rule. Package metadata and receipts
remain outside the eventual merged `/usr` tree. No blanket `usr/**` copy.

Measured identity check:

```sh
fc-scan --format '%{family}\t%{style}\t%{postscriptname}\n' \
  stage-hack-mono/usr/share/fonts/TTF/*.ttf
```

Result: family `Hack Nerd Font Mono`; styles Bold, Bold Italic, Italic,
Regular; PostScript names `HackNFM-Bold`, `HackNFM-BoldItalic`,
`HackNFM-Italic`, `HackNFM-Regular`. No font bytes were modified. This checks
font identity and parser acceptance, not every glyph, application shaping, or
Flatpak accessibility. At measurement, `pacman -Q` found none of the queried
Hack/Iosevka/IosevkaTerm/Symbols packages and `fc-list : family file` filtered
for Nerd/Iosevka returned no rows. Cached font archives therefore do not imply
installation; the operator's supplied zero-Nerd-font baseline is consistent
with these limited checks. No Rio configuration or sandbox query was performed.

### What normal installation would do

Pacman would enforce dependency/conflict rules, track file ownership and package
state, and run relevant scriptlets and transaction hooks. Payload staging does
none of these. The actual host `fontconfig.hook` triggers on font/config paths
for install/upgrade/remove and runs `/usr/bin/fc-cache -s` after the transaction.
`40-fontconfig-config.hook` handles default fontconfig configuration via its
helper script. These were read, not executed.

The future activation path must separately decide cache invalidation/rebuild
and application restart or rescan. Stale caches are different from missing
payload. Do not embed a build-host fontconfig cache as portable package data;
host and Flatpak views may require different handling. The commissioned target
is `/usr/share/fonts`, with Rio reportedly seeing `/run/host/fonts`; the other
research slice owns merge mechanics and the eventual end-to-end visibility test.

## Storage budget

| Layer | Measured bytes | Interpretation |
|---|---:|---|
| Hack compressed cache | 2,926,223 | Artifact; plus 566-byte detached signature |
| Full unpacked payload | 32,245,724 | Sum of regular `usr/` members, agrees with metadata ISIZE |
| All 12 font files | 32,241,980 | Excludes license |
| Full tar regular entries | 32,252,526 | Includes package metadata |
| Decompressed tar stream | 32,276,480 | Padding/headers included; held in memory, not written as a full tree |
| Selected four Mono fonts + license | 10,699,208 | Actual five-file staged content |
| Staged allocated storage (`du -B1`) | 10,735,616 | This ext4 filesystem, including directories/allocation |
| Mirror DB snapshot | 11,598,372 | Research metadata overhead; isolated query has another copy |

No full extracted tree was materialized. The research keyring copies and
transcripts add overhead; do not mistake scratch totals for minimum build cost.
An immutable store plus separately copied extension tree adds another selected
payload's worth; a generated image adds its measured image size and build-temp
cost. None was built here. Compression must be measured on that format, and
CoW/reflink support must be tested, not assumed (home backing is ext4 here).
Hardlinking a mutable store into a supposedly immutable output is unsafe.
Budget old and new artifacts/stages concurrently for deliberate upgrades.
Use home/offload capacity for these layers rather than the small `/var` budget.

## Future builder contract and decisions

Proposed pipeline, not implemented:

1. Resolve catalog family → repository/package and explicit style selection.
   Record repository snapshot hash, precedence, architecture, version and URL.
2. Download into private home-backed cache with limits, HTTPS policy, temporary
   names and completion checks. Reused cache bytes still require verification.
3. Verify signature/trust, checksum and length; inspect signed metadata and
   compare identity to the requested package. Pin actual artifacts, not just names.
4. Classify and approve members. Resolve license dependencies explicitly;
   fail on unknown payload categories, collisions, or unsatisfied requirements.
5. Stage normalized regular font/license files, scan font identity and hash
   them; publish an immutable content-addressed result and selection manifest.
6. Hand that result to extension construction/activation, with a separate
   deliberate upgrade and rollback decision. Keep old generations until an
   explicit cleanup request; no automatic prune.

Manifest should include package name/base/version/repo/architecture, archive
URL/size/hash and signature hash, signer and trust evidence, keyring snapshot,
DB snapshot, policy/tool versions, selected and excluded paths with reasons,
file hashes/modes/sizes, license files, and scanned family/style names. Separate
volatile receipt timestamps from normalized deterministic build inputs; fix
output ordering and mtimes when image reproducibility becomes a requirement.

`build-sidepkg.ts` should own resolution through verified staging and eventually
the artifact-build handoff. `install-sidepkg.ts` should consume that manifest,
check compatibility and conflicts against current host/other extensions, present
the intended generation, and coordinate explicitly authorized activation/cache
work. It should not silently redownload “latest,” run package scriptlets, or
copy arbitrary package trees into `/usr`. Both stubs currently lack this logic.

Font classification matters: this package is architecture-independent font data
with a self-contained license. Other font packages may ship aliases/config,
symlinks, shared license packages, generators, or dependencies. `arch=any` alone
does not certify safety. Executables need ABI/library/interpreter paths, data
paths, users, permissions, services, hooks and host compatibility analysis;
this experiment establishes no generic package relocation solution.

Collision checking must cover paths and logical font family/style identities:
different file names can expose duplicate families, and same-path files across
packages or generations need an explicit policy. Consider host fonts and other
extensions, not only packages in this one build. Recheck after SteamOS updates;
persisted bytes do not imply continued compatibility or absence of overlap.

Open decisions: actual catalog ownership and schema; default variant/style
selection; trusted-keyring maintenance; repository snapshot/rollback policy;
license dependency closure; image generation and compatibility declarations;
host/Rio cache and visibility proof; collision policy and explicit retirement.

## Connections and missing catalog

- [Package asks and sysext instances](/doc/sidepkg/README.md): subsequent
  implementation turns declared asks into per-package Compfuzor deployments,
  with literal `var/<ask>` aliases and unpacked extension generations. This
  research remains the earlier artifact-handling evidence, not a live merge test.
- [Deck guide](/doc/deck/README.md): persistence/recovery context explains why
  a home-backed build survives while ordinary `/usr` installation does not.
  This account adds current measured package paths without rewriting that guide.
- [sidepkg stub](/sidepkg.opt.pb): the intended build/install split is a useful
  starting point, but its `pacman -Sw`/whole-tar extraction sketch needs the
  authenticated narrow-selection boundary above.
- [steamdeck-pacman](/steamdeck-pacman.srv.pb): already excludes fonts because
  their full variants consume the update-wiped root. Its “confext” wording is
  historical context; `/usr/share/fonts` is the requested sysext payload target.
- **`vars/fonts.yaml` does not exist in this checkout**, and no
  `FONTS_CATALOG` definition was found under `vars/`. The stub describes a
  prospective interface, not an available catalog. No catalog entry was used.
- [nerd-fonts playbook](/nerd-fonts.opt.pb): earlier download/install precedent,
  but excludes license/Markdown/text files during extraction; do not carry that
  exclusion into this builder. [fonts.pb](/fonts.pb) is older raw-download and
  symlink practice, not package-authentication or persistent-extension evidence.

The document pass found no existing `doc/` sidepkg/sysext/confext account to
cross-link at writing time. Parallel systemd capability research is intentionally
outside this artifact pipeline's evidence.
