#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Arch } from './devices.ts'

const usage = `Usage: seedctl COMMAND [options]

  status --live    Compare the running root and entry with the defaults.
  plan             Inspect a mounted blank target and first-install inputs.
  provision        Install and select the first root/UEFI pair on that target.
  replicate        Deliver one immutable Btrfs snapshot, without installing a slot.
  identity         Preview or arm first boot on an offline clone.
  firstboot        List, preview or reset selected settings on an offline clone.

See seedctl COMMAND --help for details.`
const statusHelp = `Usage: seedctl status --live [--json]

Compare the running root and boot entry with the Btrfs and loader defaults.
Missing observations are reported as unknown. Status does not mount the ESP.
Exit 0 means the report was produced; read the comparisons for the result.`
const firstHelp = (cmd: string) => `Usage: seedctl ${cmd} --disk DEVICE --top PATH --esp PATH \\
  --source SNAPSHOT --boot BUNDLE --entry FILE.conf --generation YYYYMMDD${cmd === 'provision' ? ' \\\n  --confirm GPT-DISK-UUID' : ''} [--arch amd64|arm64] [--flavor NAME] [--json]

  --disk         Whole GPT disk (prefer /dev/disk/by-id); BIOS/ESP/swap/arch-root types.
  --top          Already-mounted writable Btrfs subvolid=5,compress=zstd:3; default ID 5.
  --esp          Already-mounted writable blank vfat ESP on that same disk.
  --source       Trusted immutable Btrfs RO snapshot or retained RO receive (not /).
  --boot         Trusted staged boot root: loader/entries/FILE.conf and its referenced
                 linux/initrd paths. The entry needs title, version, and no cmdline.
                 Supply a matching generic initrd. Kernel bytes, modules, and the
                 systemd-boot EFI binary must also be in the immutable source.
  --entry        Exact basename including .conf; unrelated boot files are ignored.
  --generation   Date for the canonical writable root slot.
  --arch         Architecture, defaults to the host (amd64 or arm64).
  --flavor       Image family in root/FLAVOR/ARCH/DATE[-TAG] (default: superbfowle).
  --tag          Optional destination slot suffix, e.g. workshop. Does not set hostname.
  --json         Output the checked plan or the selected-pair receipt as JSON.
${cmd === 'provision' ? '  --confirm      Exact GPT disk UUID printed by plan (root required).\n' : ''}
Keep source, bundle and target mounts quiescent. Requires btrfs, flock and repart
in PATH. No format, mount, firmware variables, BIOS bootloader, or retry. Existing
target data is refused; the new writable clone gets a replacement /etc/fstab.
${cmd === 'plan' ? 'Plan is observational; it does not send a stream, write a plan file or prove boot.' : 'An interruption retains evidence under TOP/.seedctl-first-install/; inspect the\ncheckpoint and any pending selectors before booting. Success does not prove boot.'}`

const helpArg = { type: 'boolean', short: 'h' } as const
const jsonArg = { type: 'boolean' } as const
const pathArg = { type: 'string' } as const
const selectorArg = { type: 'string', multiple: true } as const
const replicateHelp = `Usage: seedctl replicate --source SNAPSHOT --top DIR --into RELATIVE-DIR \\
       (--full | --parent SNAPSHOT --received-parent SNAPSHOT) \\
       [--compress any|none|ALGORITHM[:LEVEL]] [--dry-run] [--json]

Use distinct, trusted local single-device Btrfs filesystems and keep them
quiescent. DIR is an exact writable subvolid=5 mount; RELATIVE-DIR is an existing
ordinary directory below it. Use canonical absolute paths for top and snapshots.
The output basename must not exist. Both incremental parents must be RO and the
received parent must match the sender parent's stream identity. No fallback to full.

Plain proto-2 only. The receiver must show compression (default any), or waive
the check explicitly with --compress none. Dry-run does not send or write.
Apply requires root. Inspect TOP/.seedctl/replicate after failure; partial output
is kept. No OS files, boot selectors, host lineage marker or slot are involved.`
const identityHelp = `Usage: seedctl identity plan|arm --root DIR [--json]

DIR must be a canonical absolute path to a trusted, quiescent offline system.
Plan changes nothing. Arm needs a writable root. It writes uninitialized to the
existing machine-ID inode (or exclusively creates the file) and removes the
copied D-Bus ID, SSH host keys, random seed, credential secret and journal contents.
Review those losses with plan. Accounts, basic settings and block IDs stay intact.
Boot normally afterward; key regeneration depends on guest services.`
const firstbootHelp = `Usage: seedctl firstboot list [--json] [selectors]
       seedctl firstboot plan --root DIR [--json] [selectors]
       seedctl firstboot reset --root DIR --include SELECTOR [--json] [selectors]

  --include SELECTOR  Catalog ID or root-relative path glob, repeatable (union).
  --exclude SELECTOR  Same syntax; repeatable; exclusion always wins.
  --root DIR          Canonical absolute path to a quiescent offline system (not /).

Quote globs, e.g. --include '/etc/*' --exclude hostname. List uses no target;
plan changes nothing. Reset requires an explicit include and only unlinks
catalog leaves. It does not arm first boot, run systemd-firstboot, clear clone
identity or reset accounts. See doc/mkosi/firstboot.md.`

/** Reject duplicate singular options, including short aliases. */
function uniqueOptions(tokens: readonly { kind: string; name?: string }[], repeatable: string[] = []) {
  const seen = new Set<string>()
  for (const token of tokens) if (token.kind === 'option' && token.name && !repeatable.includes(token.name)) {
    if (seen.has(token.name)) throw new Error(`duplicate --${token.name}`)
    seen.add(token.name)
  }
}

async function identityCommand(args: string[]): Promise<void> {
  const [mode, ...rest] = args
  if ((!mode || mode === '--help' || mode === '-h') && !rest.length) return console.log(identityHelp)
  if (mode !== 'plan' && mode !== 'arm') throw new Error(identityHelp)
  const { values, tokens } = parseArgs({ args: rest, tokens: true, options: { root: pathArg, json: jsonArg, help: helpArg } })
  if (values.help) return console.log(identityHelp)
  uniqueOptions(tokens)
  if (!values.root) throw new Error('missing --root; name a canonical absolute path to an offline system')
  const { formatIdentity, identity } = await import('./identity.ts')
  const report = await identity(mode, values.root)
  console.log(values.json ? JSON.stringify(report, null, 2) : formatIdentity(report))
  if (report.error) process.exitCode = 1
}

async function replicateCommand(args: string[]): Promise<void> {
  const bool = { type: 'boolean' } as const
  const { values, tokens } = parseArgs({ args, tokens: true, options: {
    source: pathArg, top: pathArg, into: pathArg, full: bool, parent: pathArg, 'received-parent': pathArg,
    compress: pathArg, 'dry-run': bool, json: jsonArg, help: helpArg,
  } })
  if (values.help) return console.log(replicateHelp)
  uniqueOptions(tokens)
  if (!values.source || !values.top || !values.into) throw new Error('replicate requires --source, --top and --into')
  const { parent, 'received-parent': receivedParent } = values
  let transport: { mode: 'full' } | { mode: 'incremental'; parent: string; receivedParent: string }
  if (values.full && parent === undefined && receivedParent === undefined) transport = { mode: 'full' }
  else if (!values.full && parent && receivedParent) transport = { mode: 'incremental', parent, receivedParent }
  else throw new Error('choose --full or both --parent and --received-parent')
  const opts = { ...transport, source: values.source, top: values.top, into: values.into, compress: values.compress ?? 'any' }
  const { inspectReplication, replicate } = await import('./replicate.ts')
  if (values['dry-run']) {
    const plan = await inspectReplication(opts)
    return console.log(values.json ? JSON.stringify(plan, null, 2) : [
      `${plan.mode} proto-2 plain receive planned (no writes)`,
      `Source: ${plan.source.path} (RO; FS ${plan.source.fs.uuid}, stream UUID ${plan.source.sendUuid})`,
      `Destination: ${plan.destination} (FS ${plan.target.fs.uuid}; compression ${plan.target.compression ?? 'not configured'})`,
      ...(plan.parent ? [`Parent: ${plan.parent.path} -> ${plan.receivedParent!.path}`] : []),
      'Stream size unknown. A successful preview does not prove receive will fit or apply.',
    ].join('\n'))
  }
  const result = await replicate(opts)
  console.log(values.json ? JSON.stringify(result, null, 2) : [
    `Received ${result.received.path} (RO; FS ${result.received.fs.uuid}, received UUID ${result.received.receivedUuid})`,
    `Source: ${result.plan.source.path} (FS ${result.plan.source.fs.uuid}); ${result.transport.bytes} bytes, plain proto-2`,
    `Receipt: ${result.receiptPath}`,
  ].join('\n'))
}

async function firstbootCommand(args: string[]): Promise<void> {
  const [mode, ...rest] = args
  if ((!mode || mode === '--help' || mode === '-h') && !rest.length) return console.log(firstbootHelp)
  if (mode !== 'list' && mode !== 'plan' && mode !== 'reset') throw new Error(firstbootHelp)
  const { values, tokens } = parseArgs({ args: rest, tokens: true, options: {
    ...(mode === 'list' ? {} : { root: pathArg }), include: selectorArg, exclude: selectorArg, json: jsonArg, help: helpArg,
  } })
  if (values.help) return console.log(firstbootHelp)
  uniqueOptions(tokens, ['include', 'exclude'])
  const { selectFirstboot, firstboot, formatFirstboot } = await import('./firstboot.ts')
  const include = values.include ?? [], exclude = values.exclude ?? []
  if (mode === 'list') {
    const entries = selectFirstboot(include, exclude)
    return console.log(values.json ? JSON.stringify({ mode, entries }, null, 2) : entries.map(a =>
      `${a.id}  ${a.path}  ${a.description}${a.reason ? ` (skipped: ${a.reason})` : ''}`).join('\n'))
  }
  if (typeof values.root !== 'string' || !values.root) throw new Error('missing --root; see seedctl firstboot --help')
  const report = await firstboot(mode, values.root, include, exclude)
  console.log(values.json ? JSON.stringify(report, null, 2) : formatFirstboot(report))
  if (report.error) process.exitCode = 1
}

/** Dispatch a command only after strict parsing; help does not probe the host. */
async function main(args: string[]): Promise<void> {
  const [cmd, ...rest] = args
  if ((!cmd || cmd === '--help' || cmd === '-h') && !rest.length) return console.log(usage)
  if (cmd === 'firstboot') return firstbootCommand(rest)
  if (cmd === 'identity') return identityCommand(rest)
  if (cmd === 'replicate') return replicateCommand(rest)
  if (cmd === 'status') {
    const { values } = parseArgs({ args: rest, options: { live: { type: 'boolean' }, json: jsonArg, help: helpArg } })
    if (values.help) return console.log(statusHelp)
    if (!values.live) throw new Error(statusHelp)
    const [{ collectLive }, { report, format }] = await Promise.all([import('./live.ts'), import('./status.ts')])
    const result = report(await collectLive())
    return console.log(values.json ? JSON.stringify(result, null, 2) : format(result))
  }
  if (cmd !== 'plan' && cmd !== 'provision') throw new Error(usage)
  const { values, tokens } = parseArgs({ args: rest, tokens: true, options: {
    disk: pathArg, top: pathArg, esp: pathArg, source: pathArg, boot: pathArg, entry: pathArg,
    generation: pathArg, arch: pathArg, flavor: pathArg, tag: pathArg, json: jsonArg, help: helpArg,
    ...(cmd === 'provision' ? { confirm: pathArg } : {}),
  } })
  if (values.help) return console.log(firstHelp(cmd))
  uniqueOptions(tokens)
  function required(key: 'disk' | 'top' | 'esp' | 'source' | 'boot' | 'entry' | 'generation' | 'confirm') {
    const value = values[key]
    if (typeof value !== 'string' || !value) throw new Error(`missing --${key}; see seedctl ${cmd} --help`)
    return value
  }
  const opts = { disk: required('disk'), top: required('top'), esp: required('esp'), source: required('source'),
    boot: required('boot'), entry: required('entry'), generation: required('generation'), flavor: values.flavor ?? 'superbfowle',
    tag: values.tag, arch: (values.arch ?? (process.arch === 'x64' ? 'amd64' : process.arch)) as Arch }
  const { formatPlan, inspectInstall, provision } = await import('./provision.ts')
  if (cmd === 'plan') {
    const { plan } = await inspectInstall(opts)
    return console.log(values.json ? JSON.stringify(plan, null, 2) : formatPlan(plan))
  }
  const result = await provision(opts, required('confirm'))
  console.log(values.json ? JSON.stringify(result, null, 2) : [
    `Selected ${result.current.slot} (Btrfs ID ${result.current.rootId}) and ${result.current.pin}; boot not tested.`,
    `Receipt: ${result.receiptPath}`,
    `To seed another disk: use --source TOP/${result.reuse.sourceRelativeToTop} (mount this disk's Btrfs subvolid=5 at TOP),`,
    `--boot this disk's mounted ESP, and --entry ${result.reuse.entry}.`,
  ].join('\n'))
}

if (process.argv[1]) realpath(process.argv[1]).then(path => {
  if (path === fileURLToPath(import.meta.url)) return main(process.argv.slice(2))
}).catch(error => { console.error(`seedctl: ${error.message}`); process.exitCode = 1 })
