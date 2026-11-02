---
type: Reference
title: Package asks and sysext instances
description: Sidepkg's CONFIG package receiver, recursive per-package Compfuzor deployments, and unpacked extension assembly.
resource: /doc/sidepkg/README.md
status: draft
generated: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-02}
sources:
  - resource: opencode://ses_e711270bcffeMTDwGy9SwqUGwq
    title: User selects declared package instances, literal var aliases, CONFIG asks and a sysext assembler; parent integrates playbooks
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
  var/extra-3.9/ttf-hack-nerd             # symlink to the child's var/
      -> /opt/sysext-ttf-hack-nerd/var

/opt/sysext-ttf-hack-nerd/                # TYPE=sysext INSTANCE=ttf-hack-nerd
  bin/assemble-sysext                    # rebuild this package via its manager
  etc/package.json
  var/                                  # artifacts, receipts, generations
    current -> generations/.../sysext-ttf-hack-nerd
    generations/.../sysext-ttf-hack-nerd/
      usr/share/fonts/...
      usr/share/licenses/...
      usr/lib/extension-release.d/extension-release.sysext-ttf-hack-nerd
```

The original ask's slash is retained in the manager's alias path. An unqualified
ask uses `var/ttf-hack-nerd`. Both can identify the same canonical instance;
aliases are not extra payload copies. Package versions and provenance belong in
the build receipts, rather than making a new Compfuzor instance per version.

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

Directory permissions still apply. The runtime never invokes sudo. On Deck,
generation must use the operator's established writable directories or a scratch
prefix and typed `BECOME: false`; elevated commands belong in the operator's
terminal. Generate-only commands do not install missing tools.

`SIDEPKG_INSTANCES_ROOT` defaults to `OPTS_DIR` (`/opt`).
`SIDEPKG_COMPFUZOR_ROOT` defaults to the generating checkout's `playbook_dir`.
**For remote generation, set it to the checkout on the target**, not the
controller's checkout. The assembler uses that checkout and its `ansible.cfg` to
invoke `sysext.opt.pb` through the local connector, passing the resolved package
name as `INSTANCE`. Ansible and the updated companion playbook must be available
on the assembly machine.

For an unprivileged scratch deployment on the Deck, use a home-backed `OPTS_DIR`
and set `SIDEPKG_COMPFUZOR_ROOT` to the target checkout. That changes both the
manager and default child homes without changing the package-instance convention.

## CONFIG enumerates the asks

`SIDEPKG_PACKAGES` seeds `etc/packages.d/00-playbook.conf`; each line is one
package ask. Ordinary `.conf` drop-ins add asks, with blank lines and `#` comments
permitted. Re-rendering replaces the playbook-owned seed and preserves other
contributions.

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

- [Package surgery research](/doc/sidepkg/package-surgery0.gpt6a.md) establishes
  the verified Hack font artifact and explains cached URLs, signatures and the
  difference between package dependencies and build-environment metadata.
- [Deck guide](/doc/deck/README.md) owns the persistence and operator privilege
  model. Native extension research receipts remain on Deck at
  `~/sysext/report.md` and `~/sysext/transcript.txt`.
- [CONFIG](/doc/config/README.md) owns the declaration/assembly/runtime interface
  reused for package asks; no new package-list registry is introduced here.
- [`tests/integration/sidepkg.test.py`](/tests/integration/sidepkg.test.py)
  exercises the actual manager and child playbooks with scratch roots and the
  CONFIG receiver. Core runtime tests are under `tests/sidepkg/`.

Live merge, host/Rio font visibility, boot activation and OS-update recovery are
distinct from builder verification and have not been established by these
playbook changes.
