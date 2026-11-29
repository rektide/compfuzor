---
type: Index
title: Compfuzor Toolkit
description: Toolkit entry point and reading map for host-configuration playbooks and subsystems.
resource: /README.md
status: active
modified: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-29}
sources:
  - resource: "opencode://ses_ddaa23e0bffeQwuFPCOZ1mdeGp"
    title: Move Cozimer into Compfuzor and link its package documentation
  - resource: "opencode://ses_de8f7bb4effeGJ4b7RHTB4FsNK"
    title: Add the lance-tools source playbook to the storage reading map
  - resource: "opencode://ses_defd949f0ffeIQkDOYYxfngZ76"
    title: Add the standalone btrfs-backup source playbook to the storage reading map
  - resource: opencode://ses_df34f1b93fferuUVPPEqI72dyQ
    title: Add the cozimer playbook and keep its README current with the reader's commands
  - resource: opencode://ses_e0495c131ffezjN6HrC1pdGN6K
    title: Add the standalone LAN-only caching CoreDNS deploy and verification guide
  - resource: opencode://ses_e29ea7a8bffeXbpW67JklWns6i
    title: Add Surface userspace source-package builds and CONFIG patch offers for debplus to the hardware reading map
  - resource: opencode://ses_e2eb0b352ffeh5g3ypwt7l0PC1
    title: swift-wizard — add the standard udev subsystem to the hardware reading map
  - resource: opencode://ses_ea4f8ada0ffewNWIOJfvKurc66
    title: tidy-tiger — publish term-preserver and settle its /opt rust deployment
  - resource: opencode://ses_eaf8225bdffePtIv2dlUZgAGb3
    title: brave-sailor — add the maintained Playwright/OpenCode/Firefox return point; prior toolkit account retained
  - resource: opencode://ses_e5f71206effeDzieTUO8ZOUuzg
    title: Add the btrfs image-delivery and root-slot toolkit reading map
  - resource: opencode://ses_e5258aa44fferj6FGQtHxF4dpc
    title: quick-eagle — add the proposed shared-backup subsystem assessment to the storage reading map
  - resource: opencode://ses_e50822272ffe0ONdBETFZqUM3F
    title: sunny-garden — combine the fclones source build and offline backup maps, with the usage guide in the playbook
---

# Compfuzor Toolkit

Compile-and-apply system for host configuration. Users declare intent in
playbooks (`.pb`); compfuzor compiles that intent into subsystem state,
synthesizes shared artifacts, then applies the result to repositories,
filesystems, services, packages, and kernel state.

## Networking

- [LAN-only caching CoreDNS](/doc/coredns-lan/README.md): a dedicated IPv4
  listener, scoped private zone, and DNS-over-TLS forwarding without replacing
  the host resolver or cluster DNS.

## Desktop ecosystems

- [Noctalia desktop architecture and operations](/doc/noctalia/README.md):
  Umbriel + Noctalia v5, portal capture, optional greetd greeter, installation,
  user-systemd session lifecycle, safe cutover, updates, and troubleshooting.

## Hardware examples

- [Linux Surface / debplus](/doc/linux-surface/README.md): optional per-laptop
  userspace source-package builds, declarative kernel-patch offers consumed by
  debplus, optional prebuilt packages, and device-specific activation boundaries.
- [Declarative udev rules](/doc/udev/README.md): standard rule staging,
  managed system publication, and explicit reload with scoped retriggers;
  used by Sensel Morph, kfreestyle2d, and Surface Dial.
- [Kinesis / Kanata examples](/kinesis/README.md): opt-in alternatives for
  keyboard-controlled BlueTurn layers and SmartSet-backed modifier keys, with
  [an example-based guide](/doc/kinesis/kanata.md). Current root playbooks remain
  unchanged.

## Developer storage

- [Btrfs image delivery and root slots](/doc/btrfs/README.md): portable mkosi
  trees, installation into repart-compatible slots, image maintenance tools,
  and the boundary between installation and boot activation.
- [btrfs-backup source playbook](/btrfs-backup.src.pb): build and install the
  CLI for incremental Btrfs subvolume backups. Jobs and retention stay manual.
- [lance-tools source playbook](/lance-tools.src.pb): build and install the
  Lance format's inspector and dataset-repair CLI from the `lance` monorepo.
  Installed as a copied file, so the checkout can be removed afterwards.
- [Rust cache and age-based reclamation](/doc/rust-storage/README.md): independent
  user-scoped sccache and cargo-sweep deployments, inert rendering, explicit
  tool installation, and approved persistent sweep timers.
- [Shared backup jobs proposal](/design/backup/draft0.gpt61sol.md): assessment of
  the k3s/OpenCode helpers and a proposed capture/verify/deliver subsystem;
  application recovery stays native. Design only, not an installed capability.
- [Offline photo backup maps and fclones](/fclones.src.pb): the source build and
  its embedded README cover BLAKE3 destination maps, offline comparisons, and
  scoped refreshes. A match is historical, not proof of current recoverability.

## Terminal tools and Rust delivery

- [term-preserver deployment](/doc/term-preserver/README.md): standard rust
  deployment at /opt/term-preserver-git, binary in /usr/local/bin, and Deck's
  compiler-less native build via a Zig target linker.
- [Optional Rust binary delivery](/design/rust-delivery/seed0.gpt61s.md): a
  proposed artifact-transfer alternative, distinct from local `RUST_COPY` installs.
- [Assembly, offer and registry reader](packages/cozimer/doc/README.md): `cozimer` lists the
  marked blocks of an assembled `zimenv`/`zimrc`, what each deployment offers
  and whether an account took it, and what the rendezvous registry holds. A
  debug tool built from `packages/cozimer` by [its source playbook](cozimer.src.pb).

## Browser automation

- [Playwright MCP, CLI, and Firefox](/doc/playwright/README.md): installed tools,
  OpenCode V2 integration, separate-profile browser control, and why the live
  personal Firefox profile cannot be attached through Playwright.

## Filter plugins

The authoritative plugin catalog, signatures, undefined-value behavior, and
deprecation status live in [`library/README.md`](/library/README.md). This
section highlights the merge and bin-generation interfaces used by playbooks.

### `cfmerge`

[`cfmerge.py`](/library/filter_plugins/cfmerge.py) owns the public merge API.
Layers are variadic and `preset=` is keyword-only:

```jinja2
{{ existing | merge_list(incoming, preset='bins_generated') }}
{{ defaults | merge_dict(overrides, preset='overlay') }}
{{ records | merge_fields(profile={
  'BINS': {'preset': 'bins_generated'},
  'ENV': {'preset': 'overlay'},
}) }}
```

The filter input is the first layer and positional arguments are later layers.
Common list presets include `append`, `append_unique`, `merge_keyed`, and
`bins_generated`; common mapping presets include `overlay` and
`tool_versions_overlay`. `bins_generated` merges BINS by `name` and
concatenates `early`, `generated`, `run_all`, `origin_subsystems`, and
`bypass_scopes` across collisions.

Related active filters include:

| Filter | Purpose |
|---|---|
| `normalize` | Convert one value to the registered `list`, `mapping`, `items`, or `identity` shape. |
| `combine_iff` | Overlay mappings while skipping undefined overlays and values. |
| `join2` | Normalize and join text contributions without iterating strings as characters. |

### Bin helpers and composers

[`files/_bin`](/files/_bin) selects composable `env`, `setopts`, `loud`,
`report`, and `guard` helpers. `DEFAULT_HELPERS` supplies the global baseline;
per-bin `base_helpers` and `helpers` add layers, while `helpers: false` is the
nuclear opt-out. [`resolve_helpers`](/library/filter_plugins/helpers.py)
deduplicates dependencies and emits helpers in canonical order.

[`resolve_bin_disarm`](/library/filter_plugins/bin_disarm.py) derives broad and
nested action guards from mergeable subsystem metadata. Explicit `bypass`
extends automatic policy, `bypass: false` disables it, and direct `.sh` records
fall back to TYPE. Generated compositors remain unguarded parent runners.

[`bin_composers`](/library/filter_plugins/bin_composers.py) builds action
compositor bins from explicitly named scripts. It recognizes `build*.sh`,
`install*.sh`, `apply*.sh`, and `uninstall*.sh` (which composes like install
but runs its phase lanes in reverse), groups by action, scope, and subsystem,
and emits canonical entry points whose `run_all` lists invoke child scripts.

```jinja2
BINS: "{{ BINS | bin_composers }}"
# build-kernel-{modprobe,sysctl}.sh -> build-kernel.sh -> build.sh
# install.sh + install-user.sh -> install.sh + install-user.sh (scoped)
```

Set `compose: false` on a bin to exclude it from composition (e.g. library
scripts sourced by other scripts like `install-unit.sh`).

### Other filters

| Filter | File | Purpose |
|---|---|---|
| `build_install_bins` | [`build_install_bins.py`](/library/filter_plugins/build_install_bins.py) | Standard build/install bin entries for a stem name |
| `zim_fragment` | [`zim_fragment.py`](/library/filter_plugins/zim_fragment.py) | Render zim module declarations as zmodule lines |
| `ansible_cmdline` | [`cmdline.py`](/library/filter_plugins/cmdline.py) | Parse ansible-playbook command lines |
| `get`, `get_path` | [`get.py`](/library/filter_plugins/get.py) | Safe dotted-path traversal |

### Deprecated soak

The retired implementations remain available for inspection but are disabled
under Ansible's `*.py` discovery: [`merge.py.deprecated`](/library/filter_plugins/merge.py.deprecated),
[`merge_strategy.py.deprecated`](/library/filter_plugins/merge_strategy.py.deprecated),
[`mergeKeyed.py.deprecated`](/library/filter_plugins/mergeKeyed.py.deprecated),
[`arrayitize.py.deprecated`](/library/filter_plugins/arrayitize.py.deprecated),
[`listify.py.deprecated`](/library/filter_plugins/listify.py.deprecated), and
[`dictify.py.deprecated`](/library/filter_plugins/dictify.py.deprecated).

## Vars profiles

Profiles are ordinary extra-vars files; Compfuzor does not infer them from the
host. [`vars/containered.yml`](/vars/containered.yml) materializes every
hierarchy family inside `DIR` and reverses the structural links (e.g.
`/etc/opt/<name> -> <DIR>/etc`) for deployments that must be one portable
tree, such as containers:

```sh
ansible-playbook -i 'localhost,' -c local app.opt.pb -e @vars/containered.yml
```

SteamOS does not use a path profile: `steamos-offload.srv.pb` bind-mounts
`/usr/local` and `/etc/opt` from SteamOS's persistent home instead.

## Architecture contract

See [`doc/arch.md`](doc/arch.md) for the full subsystem model, phase lifecycle,
prefix conventions, and worked examples.

See [`doc/subsys.md`](doc/subsys.md) for the subsystem contrib pattern,
`gen_*.tasks` conventions, and how to add a new subsystem.

The config/filesystem seam is defined under
[`Config assembly and filesystem effects`](doc/arch.md#config-assembly-and-filesystem-effects):
config owns assembly intent and ordering, while filesystem tasks own directory
and file effects.

## Task file prefixes

| Prefix | Phase | Purpose |
|---|---|---|
| `sub_*` | compile.transform | Validate input, build subsystem contracts and state |
| `gen_*` | compile.synthesis | Aggregate contribs into shared globals |
| `gen_bins` | compile.synthesis | Compose canonical build/install scripts from child actions |
| `fs_*` | fs-apply | Materialize files, links, downloads |

## Version-manager rendering

| Variable | Output | When |
|---|---|---|
| `TOOL_VERSIONS` | `.tool-versions` (asdf) | always rendered when non-empty |
| `MISE_VERSIONS` | `mise.toml` | when set; routes subsystem tool requirements into mise.toml |

When `MISE_VERSIONS` is present, no `.tool-versions` is emitted. The mise
renderer also adds an early `mise install` hook to generated `install.sh`.

## Python subsystem extensions

| Variable | Purpose |
|---|---|
| `PYTHON: true` | Activate python subsystem (uv venv, editable install) |
| `PYTHON_BUILD_COMMAND` | Replace generic `uv pip install -e .` with a custom command |
| `PYTHON_CONSOLE_SCRIPTS` | List of venv console scripts to expose as global links |

Console scripts are linked with `force: true` so they may be dangling until
`build.sh` creates the venv.

## Java subsystem

| Variable | Purpose |
|---|---|
| `JAVA: true` | Route a mise-pinned JDK into the deployment (`mise.toml`, `java = JAVA_VERSION`) |

The java subsystem contributes only the version pin — no build bin, no apt
packages: `build-mise.sh` installs the JDK, and wrappers reach it through
`mise x --` (cwd-pinned by the deployment's `mise.toml`). Versions are
vendor-prefixed (`JAVA_VERSION: temurin-25` is the house default); `JAVA_BYPASS`
disarms the routing. First consumer: `processing-java.opt.pb`.

## Test suite

```sh
for test in \
  tests/filter_plugins/*.test.py \
  tests/lookup_plugins/*.test.py \
  tests/integration/*.test.py
do
  python "$test" || exit 1
done
```

The integration scripts invoke real Ansible renders and syntax-check generated
bin scripts, covering helper selection and lazy same-name BINS collisions.
