#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { seedCompression } from './compression.ts'
import type { Arch } from './devices.ts'

const usage = `Usage: seedctl COMMAND [options]

  status           Inspect live or offline selectors without mounting.
  plan             Inspect a mounted blank target and first-install inputs.
  discover         Inventory attached disks and running-root evidence; no mounts.
  inspect          Privately inspect a blank disk using the running seed's retained parent.
  provision        Install and select the first root/UEFI pair on that target.
  layout           Separately review and apply destructive seed partition layouts.
  replicate        Deliver one immutable Btrfs snapshot, without installing a slot.
  slot             Snapshot a writable slot, or configure an offline seed candidate.
  boot stage       Stage files for a configured seed candidate without selecting it.
  activate         Select a verified standalone ready candidate with both selectors.
  update           Receive, prepare, rehearse, select or roll back a same-machine update.
  retire           Record a normal boot, then explicitly reclaim one old generation.
  machine install  Install a new dated machine revision on an offline seed.
  recover          Explicitly finish or restore an interrupted paired switch.
  identity         Preview or arm first boot on an offline clone.
  firstboot        List, preview or reset selected settings on an offline clone.

See seedctl COMMAND --help for details.`
const statusHelp = `Usage: seedctl status --live [--json]
       seedctl status --disk DEVICE [--top DIR] [--esp DIR] [--json]

Compare the running root and boot entry with the Btrfs and loader defaults.
Missing observations are reported as unknown. Status does not mount the ESP.
Exit 0 means the report was produced; read the comparisons for the result.`
const firstHelp = (cmd: string) => `Usage: seedctl ${cmd} --disk DEVICE --top PATH --esp PATH \\
  --source SNAPSHOT --machine-seed ARCHIVE --generation YYYYMMDD${cmd === 'provision' ? ' \\\n  --confirm GPT-DISK-UUID' : ''} [--arch amd64|arm64] [--flavor NAME] [--json]

  --disk         Whole GPT disk (prefer /dev/disk/by-id); BIOS/ESP/swap/arch-root types.
  --top          Already-mounted Btrfs subvolid=5; default ID 5. Apply requires RW,${seedCompression}.
  --esp          Already-mounted blank vfat ESP on that same disk; RW for apply.
  --source       Trusted immutable Btrfs RO snapshot or retained RO receive (not /).
  --machine-seed Trusted local compfuzor package archive for the machine store.
                 Boot payload and order come from the generation's own Type-1 entry.
  --generation   Date for the canonical writable root slot.
  --arch         Architecture, defaults to the host (amd64 or arm64).
  --flavor       Image family in image/FLAVOR/ARCH/DATE[-EXTRA] (default: superbfowle).
  --tag          Optional version suffix (same-day builds use 24-hour HHMM).
                 Source basename must be the complete version with -ro appended.
  --json         Output the checked plan or the selected-pair receipt as JSON.
${cmd === 'provision' ? '  --confirm      Exact GPT disk UUID printed by plan (root required).\n' : ''}
Keep source and target mounts quiescent. Requires btrfs, flock and sync
in PATH. No format, mount, firmware variables, BIOS bootloader, or retry. Existing
target data is refused; the new writable clone gets a replacement /etc/fstab and
the mount units for the persistent machine, home and homed sub-volumes.
${cmd === 'plan' ? 'Use --save [--store ROOT] to save reviewed intent, or plan show ID [--store ROOT].\nPlan does not send a stream, mount or prove boot.' : 'To use a saved plan: provision --plan ID --confirm GPT-DISK-UUID [--store ROOT]\n  [--until received|ready|selected] (default selected). A saved mounted plan also needs\n  --disk, --top, --esp, --source and --machine-seed. Inspect interruption evidence under\n  TOP/.seedctl/ and both selectors before booting. Success does not prove boot.'}`

const helpArg = { type: 'boolean', short: 'h' } as const
const jsonArg = { type: 'boolean' } as const
const pathArg = { type: 'string' } as const
const selectorArg = { type: 'string', multiple: true } as const
const hostArch = (): Arch => (process.arch === 'x64' ? 'amd64' : process.arch) as Arch
const updateHelp = `Usage (outputs JSON):
  seedctl update receive  HANDLES --source RO-SNAPSHOT [--parent SENDER-RO-PARENT]
  seedctl update prepare  HANDLES --slot YYYYMMDD[-EXTRA]
  seedctl update rehearse (--image COLD.raw | --disk OFFLINE-RO-DEVICE) --confirm GPT-DISK-UUID --candidate ID
                          --work-dir PRIVATE [--scratch-format qcow2|raw] [--timeout SECONDS]
  seedctl update bridge-probe --top RO-TOP --esp RO-ESP --candidate ID --run NAME
  seedctl update select   HANDLES --candidate ID --proof BRIDGE.json --policy ovmf-rehearsed
  seedctl update rollback HANDLES

HANDLES: --disk DEVICE --top RW-ID5 --esp RW-ESP --confirm GPT-DISK-UUID
Use offline mounts (noatime recommended). Receive is full without --parent, otherwise
incremental from the newest named generation. No formatting or firmware writes.
Rehearse uses a disposable qcow2 overlay by default. Raw scratch is --image only.
bridge-probe is the rehearsal's guest-only verdict, not a selectable proof. See doc/mkosi/seedctl-update.md.
After an interrupted switch use status and explicit recover finish|restore.`

async function updateCommand(args: string[]): Promise<void> {
  const [verb, ...rest] = args
  if (!verb || verb === '--help' || verb === '-h') return console.log(updateHelp)
  const probe = verb === 'bridge-probe'
  const rehearse = verb === 'rehearse'
  const extras: Record<string, string[]> = { receive: ['source'], prepare: ['slot'],
    rehearse: ['confirm', 'candidate', 'work-dir'], 'bridge-probe': ['candidate', 'run'], select: ['candidate', 'proof', 'policy'], rollback: [] }
  if (!Object.hasOwn(extras, verb)) throw new Error(updateHelp)
  const keys = rehearse ? extras[verb] : ['top', 'esp', ...(probe ? [] : ['disk', 'confirm']), ...extras[verb]]
  const { values, tokens } = parseArgs({ args: rest, tokens: true, options: {
    ...Object.fromEntries(keys.map(k => [k, pathArg])), ...(rehearse ? { timeout: pathArg, image: pathArg, disk: pathArg, 'scratch-format': pathArg } : {}),
    ...(verb === 'receive' ? { parent: pathArg } : {}), json: jsonArg, help: helpArg,
  } })
  if (values.help) return console.log(updateHelp)
  uniqueOptions(tokens)
  const v = values as Record<string, string | boolean | undefined>
  const get = (key: string) => { const s = v[key]; if (typeof s !== 'string' || !s) throw new Error(`missing --${key}`); return s }
  keys.forEach(get)
  if (rehearse) {
    const { rehearseBridge } = await import('./bridge-rehearse.ts')
    const optional = (key: string) => v[key] === undefined ? undefined : get(key)
    return console.log(JSON.stringify(await rehearseBridge({ image: optional('image'), disk: optional('disk'), scratchFormat: optional('scratch-format'), confirm: get('confirm'), candidate: get('candidate'),
      workDir: get('work-dir'), timeout: typeof v.timeout === 'string' ? get('timeout') : '600' }), null, 2))
  }
  const { receiveUpdate, prepareUpdate, selectUpdate, rollbackUpdate, probeBridge } = await import('./update.ts')
  const views = { top: get('top'), esp: get('esp') }
  if (probe) return console.log(JSON.stringify(await probeBridge({ ...views, candidate: get('candidate'), run: get('run') }), null, 2))
  const handles = { ...views, disk: get('disk'), confirm: get('confirm') }
  const output = verb === 'receive' ? await receiveUpdate({ ...handles, source: get('source'), parent: v.parent === undefined ? undefined : get('parent') }) :
    verb === 'prepare' ? await prepareUpdate({ ...handles, name: get('slot') }) :
    verb === 'select' ? await selectUpdate({ ...handles, candidate: get('candidate'), proof: get('proof'), policy: get('policy') }) : await rollbackUpdate(handles)
  console.log(JSON.stringify(output, null, 2))
}
const installHelp = `Usage: seedctl slot install --top DIR --from RO --generation YYYYMMDD \\
       --flavor NAME --arch amd64|arm64 [--tag TAG] [--json]

Make a writable same-filesystem snapshot of an explicit RO subvolume below an
exact writable Btrfs ID-5 mount. No ESP, OS tree, format or selector change.
The slot must be absent. Returns the slot and adjacent completion record.`
const configureHelp = `Usage: seedctl slot configure --disk DEVICE --top DIR --esp DIR \\
       --slot DIR --profile seed-first-install --machine-seed ARCHIVE [--json]

Configure a fresh, unselected slot from seedctl slot install. Use caller-mounted
ID-5 and vfat ESP on the same seed GPT disk. Lays out the machine, home and
homed state sub-volumes when absent, replaces fstab, writes the mount units,
masks the healer, and arms first boot (discards clone identity state). Does
not write to the ESP.`
const stageHelp = `Usage: seedctl boot stage --disk DEVICE --top DIR --esp DIR \\
       --slot DIR [--json]

Verify a configured candidate and its RO parent, and stage its generated entry on a
blank ESP. Leaves Btrfs default ID 5 and no published entry or loader pin. The
fallback EFI binary is firmware-discoverable. No EFI variables or boot test.`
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

async function preparedCommand(cmd: 'slot' | 'boot', args: string[]): Promise<void> {
  const [verb, ...rest] = args
  if ((!verb || verb === '--help' || verb === '-h') && !rest.length) return console.log(cmd === 'slot' ? `${installHelp}\n\n${configureHelp}` : stageHelp)
  const install = cmd === 'slot' && verb === 'install', config = cmd === 'slot' && verb === 'configure', stage = cmd === 'boot' && verb === 'stage'
  if (!install && !config && !stage) throw new Error(`see seedctl ${cmd} --help`)
  const { values, tokens } = parseArgs({ args: rest, tokens: true, options: {
    json: jsonArg, help: helpArg, top: pathArg,
    ...(install ? { from: pathArg, generation: pathArg, flavor: pathArg, arch: pathArg, tag: pathArg } :
      { disk: pathArg, esp: pathArg, slot: pathArg, ...(config ? { profile: pathArg, 'machine-seed': pathArg } : {}) }),
  } })
  if (values.help) return console.log(install ? installHelp : config ? configureHelp : stageHelp)
  uniqueOptions(tokens)
  const parsed: Record<string, unknown> = values
  const required = (name: string): string => {
    const v = parsed[name]
    if (typeof v !== 'string' || !v) throw new Error(`missing --${name}`)
    return v
  }
  const top = required('top')
  const { installSlot, configurePrepared, stagePrepared } = await import('./prepared.ts')
  if (install) {
    const done = await installSlot({ top, from: required('from'), generation: required('generation'), flavor: required('flavor'), arch: required('arch') as Arch,
      tag: typeof parsed.tag === 'string' ? parsed.tag : undefined })
    return console.log(values.json ? JSON.stringify(done, null, 2) : [
      `Installed ${done.path} (RW; ID ${done.slot.id}, UUID ${done.slot.uuid})`,
      `FS ${done.fsUuid}; RO parent ${done.sourcePath} (local UUID ${done.source.uuid})`,
      `Btrfs default unchanged (${done.defaultBefore} → ${done.defaultAfter}); boot selectors not touched.`,
      `Record: ${done.recordPath}`,
    ].join('\n'))
  }
  const mounts = { top, disk: required('disk'), esp: required('esp'), slot: required('slot') }
  if (config) {
    const done = await configurePrepared({ ...mounts, profile: required('profile'), machineSeed: required('machine-seed') })
    return console.log(values.json ? JSON.stringify(done, null, 2) : `Configured ${done.slotPath} (${done.slotUuid}); identity armed, selectors unchanged.\nRecord: ${done.recordPath}`)
  }
  const done = await stagePrepared(mounts)
  console.log(values.json ? JSON.stringify(done, null, 2) : `Prepared ${done.id} for ${done.slotPath}; not selected or boot-tested.\nRecord: ${done.recordPath}`)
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
  if (cmd === 'update') return updateCommand(rest)
  if (cmd === 'machine') {
    const help = 'Usage: seedctl machine install --disk DEVICE --top RW-ID5 --esp RW-ESP --confirm GPT-DISK-UUID --version YYYYMMDD[-EXTRA] --machine-seed ARCHIVE'
    if (!rest.length || rest[0] === '--help') return console.log(help)
    if (rest[0] !== 'install') throw new Error(help)
    const { values, tokens } = parseArgs({ args: rest.slice(1), tokens: true, options: {
      disk: pathArg, top: pathArg, esp: pathArg, confirm: pathArg, version: pathArg, 'machine-seed': pathArg, help: helpArg,
    } })
    if (values.help) return console.log(help)
    uniqueOptions(tokens)
    const { disk, top, esp, confirm, version, 'machine-seed': seed } = values
    if (!disk || !top || !esp || !confirm || !version || !seed) throw new Error(help)
    return console.log(JSON.stringify(await (await import('./machine-rotate.ts')).rotateMachine({ disk, top, esp, confirm, version, seed }), null, 2))
  }
  if (cmd === 'retire') {
    const help = 'Usage: seedctl retire mark-boot --top RW-ID5 (on the normally booted seed)\n       seedctl retire --disk DEVICE --top RW-ID5 --esp RW-ESP --confirm GPT-DISK-UUID --version YYYYMMDD[-EXTRA] (offline)'
    const mark = rest[0] === 'mark-boot'
    const { values, tokens } = parseArgs({ args: mark ? rest.slice(1) : rest, tokens: true, options: {
      top: pathArg, help: helpArg, ...(mark ? {} : { disk: pathArg, esp: pathArg, confirm: pathArg, version: pathArg }),
    } })
    if (values.help) return console.log(help)
    uniqueOptions(tokens)
    const { top, disk, esp, confirm, version } = values
    if (typeof top !== 'string' || !top) throw new Error(help)
    const { recordBoot, retire } = await import('./retire.ts')
    if (mark) return console.log(JSON.stringify(await recordBoot(top), null, 2))
    if (typeof disk !== 'string' || !disk || typeof esp !== 'string' || !esp || typeof confirm !== 'string' || !confirm || typeof version !== 'string' || !version) throw new Error(help)
    return console.log(JSON.stringify(await retire({ top, disk, esp, confirm, version }), null, 2))
  }
  if (cmd === 'slot' || cmd === 'boot') return preparedCommand(cmd, rest)
  if (cmd === 'discover') {
    const { values, tokens } = parseArgs({ args: rest, tokens: true, options: { json: jsonArg, help: helpArg } })
    if (values.help) return console.log('Usage: seedctl discover [--json]\nRead only; never mounts or selects a destination.')
    uniqueOptions(tokens)
    const d = await (await import('./discover.ts')).discover()
    return console.log(values.json ? JSON.stringify(d, null, 2) : [
      `Running root: ${d.live.mount.root} (${d.live.mount.fs}, disk ${d.live.backing ?? 'unknown'}); next: ${d.live.defaultRoot ?? 'unknown'}; booted entry: ${d.live.entry ?? 'unknown'}`,
      ...d.disks.map(b => `${b.device}  ${b.bytes} B  ${b.table ?? 'no table'}${b.ptuuid ? ` ${b.ptuuid}` : ''}${b.instance ? `  LUN ${b.instance}` : ''}  ${b.isLive ? 'LIVE ' : ''}${b.uses.join(', ')}`),
      ...d.notes, 'Inventory only; select a whole disk explicitly. No mounts acquired.',
    ].join('\n'))
  }
  if (cmd === 'inspect') {
    const help = 'Usage: seedctl inspect --disk DEVICE --from live [--save-plan [--store ROOT]] [--json]'
    const { values, tokens } = parseArgs({ args: rest, tokens: true, options: { disk: pathArg, from: pathArg,
      'save-plan': jsonArg, store: pathArg, json: jsonArg, help: helpArg } })
    if (values.help) return console.log(help)
    uniqueOptions(tokens)
    if (!values.disk || values.from !== 'live' || (values.store !== undefined && !values['save-plan'])) throw new Error(help)
    const { defaultStore } = await import('./plan-store.ts')
    return (await import('./access.ts')).runManaged({ action: 'inspect', disk: values.disk, json: values.json,
      store: values['save-plan'] ? values.store ?? defaultStore : undefined })
  }
  if (cmd === 'layout') {
    const help = `Usage: seedctl layout plan --disk DEVICE --profile seed [--arch amd64|arm64] [--save [--store ROOT]] [--json]
       seedctl layout show ID [--store ROOT]
       seedctl layout apply --plan ID --confirm DEVICE [--store ROOT] [--json]
Apply destroys the old layout; no deployment can invoke it. A successful layout is not bootable.`
    const [verb, ...tail] = rest
    if ((!verb || verb === '--help' || verb === '-h') && !tail.length) return console.log(help)
    if (!['plan', 'apply', 'show'].includes(verb)) throw new Error(help)
    const { values, tokens, positionals } = parseArgs({ args: tail, tokens: true, allowPositionals: verb === 'show',
      options: { json: jsonArg, help: helpArg, store: pathArg, ...(verb === 'plan' ? { disk: pathArg, profile: pathArg, arch: pathArg, save: jsonArg } :
        verb === 'apply' ? { plan: pathArg, confirm: pathArg } : {}) } })
    if (values.help) return console.log(help)
    uniqueOptions(tokens)
    const v: Record<string, unknown> = values
    const { defaultStore, readPlan } = await import('./plan-store.ts')
    const store = values.store ?? defaultStore
    if (verb === 'apply') {
      if (typeof v.plan !== 'string' || typeof v.confirm !== 'string' || !v.plan || !v.confirm) throw new Error(help)
      return (await import('./access.ts')).runManaged({ action: 'layout', id: v.plan, confirm: v.confirm, store, json: values.json })
    }
    const { decodeLayout, planLayout } = await import('./layout.ts')
    if (verb === 'show') {
      if (positionals.length !== 1) throw new Error(help)
      return console.log(JSON.stringify(await readPlan(store, positionals[0], 'layout', decodeLayout), null, 2))
    }
    const arch = v.arch ?? hostArch()
    if ((arch !== 'amd64' && arch !== 'arm64') || typeof v.disk !== 'string' || !v.disk || v.profile !== 'seed' || (values.store !== undefined && !v.save)) throw new Error(help)
    const result = await planLayout(v.disk, arch, v.save ? store : undefined)
    return console.log(values.json ? JSON.stringify(result, null, 2) : [
      `DESTRUCTIVE layout preview only: all ${result.intent.bytesAtRisk} bytes on ${v.disk} are at risk. Profile seed, ${arch}.`,
      JSON.stringify(result.intent, null, 2), ...(result.saved ? [`Layout plan: ${result.saved.id}\nStore record: ${result.saved.path}`] : []),
    ].join('\n'))
  }
  if (cmd === 'status') {
    const { values, tokens } = parseArgs({ args: rest, tokens: true, options: { live: jsonArg, disk: pathArg, top: pathArg, esp: pathArg, json: jsonArg, help: helpArg } })
    if (values.help) return console.log(statusHelp)
    uniqueOptions(tokens)
    if (values.disk && !values.live) {
      const result = await (await import('./target-status.ts')).targetStatus({ disk: values.disk, top: values.top, esp: values.esp })
      return console.log(values.json ? JSON.stringify(result, null, 2) : [
        `Disk: ${result.disk?.device ?? 'unknown'}  GPT: ${result.disk?.identity?.gpt ?? 'unknown'}`,
        `Btrfs default: ${result.truth.defaultRoot?.id ?? 'unknown'} (${result.truth.defaultRoot?.path ?? 'unknown'})`,
        `ESP pin: ${result.truth.espState?.pin ?? result.truth.espState?.pinKind ?? 'unknown'}; entries: ${result.truth.espState?.entries.join(', ') ?? 'unknown'}`,
        ...(result.update ? [`Previous closure: ${result.update.previous?.pair.pin ?? 'not verified'}; newest generation: ${result.update.newest?.path ?? 'not verified'}`] : []),
        result.advice, ...result.notes, 'Use --json for detailed observations and records.',
      ].join('\n'))
    }
    if (!values.live || values.disk !== undefined || values.top !== undefined || values.esp !== undefined) throw new Error(statusHelp)
    const [{ collectLive }, { report, format }] = await Promise.all([import('./live.ts'), import('./status.ts')])
    const result = report(await collectLive())
    return console.log(values.json ? JSON.stringify(result, null, 2) : format(result))
  }
  if (cmd === 'activate' || cmd === 'recover') {
    const help = `Usage: seedctl ${cmd} ${cmd === 'activate' ? '--candidate READY-ID' : 'finish|restore'} --disk DEVICE --top DIR --esp DIR --confirm GPT-DISK-UUID [--json]`
    const recover = cmd === 'recover', direction = rest[0]
    if (rest.length === 1 && ['-h', '--help'].includes(direction)) return console.log(help)
    if (recover && direction !== 'finish' && direction !== 'restore') throw new Error(help)
    const { values, tokens } = parseArgs({ args: recover ? rest.slice(1) : rest, tokens: true,
      options: { disk: pathArg, top: pathArg, esp: pathArg, confirm: pathArg, ...(recover ? {} : { candidate: pathArg }), json: jsonArg, help: helpArg } })
    if (values.help) return console.log(help)
    uniqueOptions(tokens)
    const { disk, top, esp, confirm, candidate } = values
    if (!disk || !top || !esp || !confirm || !recover && typeof candidate !== 'string') throw new Error(help)
    const o = { disk, top, esp, confirm }
    const done = recover ? await (await import('./pair.ts')).recoverPair({ ...o, direction: direction as 'finish' | 'restore' }) :
      await (await import('./prepared.ts')).activatePrepared({ ...o, candidate: candidate as string })
    return console.log(values.json ? JSON.stringify(done, null, 2) : done.current ?
      `${done.disposition === 'restored' ? 'Restored' : 'Selected'} root ID ${done.current.rootId} and ${done.current.pin}; normal boot not assessed.\nReceipt: ${done.receiptPath}` :
      `Restored unselected root ID 5 and no entry or pin. No previous OS restored.\nReceipt: ${done.receiptPath}`)
  }
  if (cmd !== 'plan' && cmd !== 'provision') throw new Error(usage)
  if (cmd === 'plan' && rest[0] === 'show') {
    const { values, tokens, positionals } = parseArgs({ args: rest.slice(1), tokens: true, allowPositionals: true,
      options: { store: pathArg, json: jsonArg, help: helpArg } })
    const help = 'Usage: seedctl plan show ID [--store ROOT] [--json]'
    if (values.help) return console.log(help)
    uniqueOptions(tokens)
    if (positionals.length !== 1) throw new Error(help)
    const { defaultStore, readPlan } = await import('./plan-store.ts')
    const { decodeInstall } = await import('./install-plan.ts')
    const checked = await readPlan(values.store ?? defaultStore, positionals[0], 'first-install', decodeInstall)
    return console.log(JSON.stringify(checked, null, 2))
  }
  const { values: parsed, tokens } = parseArgs({ args: rest, tokens: true, options: {
    disk: pathArg, top: pathArg, esp: pathArg, source: pathArg, 'machine-seed': pathArg,
    generation: pathArg, arch: pathArg, flavor: pathArg, tag: pathArg, json: jsonArg, help: helpArg,
    store: pathArg, ...(cmd === 'provision' ? { confirm: pathArg, plan: pathArg, until: pathArg } : { save: jsonArg }),
  } })
  const values = parsed as typeof parsed & { plan?: string; save?: boolean; confirm?: string; until?: string }
  if (values.help) return console.log(firstHelp(cmd))
  uniqueOptions(tokens)
  const until = values.until ?? 'selected'
  if (until !== 'received' && until !== 'ready' && until !== 'selected') throw new Error('--until must be received, ready or selected')
  if (values.until !== undefined && !values.plan) throw new Error('--until requires --plan')
  if (values.store !== undefined && !(values.plan || values.save)) throw new Error('--store requires a saved plan operation')
  function required(key: 'disk' | 'top' | 'esp' | 'source' | 'generation' | 'confirm' | 'machine-seed') {
    const value = values[key]
    if (typeof value !== 'string' || !value) throw new Error(`missing --${key}; see seedctl ${cmd} --help`)
    return value
  }
  const { defaultStore, readPlan } = await import('./plan-store.ts')
  const store = values.store ?? defaultStore
  const install = async () => {
    const handles = () => ({ disk: required('disk'), top: required('top'), esp: required('esp'), source: required('source'), machineSeed: required('machine-seed') })
    if (values.plan !== undefined) {
      if ([values.generation, values.flavor, values.tag, values.arch].some(v => v !== undefined)) throw new Error('saved intent cannot be overridden')
      const { decodeInstall, executeInstall, installOptions } = await import('./install-plan.ts')
      const saved = await readPlan(store, values.plan, 'first-install', decodeInstall)
      if (saved.intent.method === 'live') {
        if ([values.disk, values.top, values.esp, values.source, values['machine-seed']].some(v => v !== undefined)) throw new Error('saved live plans reacquire their own verified mounts; omit explicit handles')
        await (await import('./access.ts')).runManaged({ action: 'provision', id: saved.id, confirm: required('confirm'), store, json: values.json, until })
        return null
      }
      return executeInstall(saved.intent, installOptions(saved.intent, handles()), required('confirm'), store, undefined, undefined, until)
    }
    const opts = { ...handles(), generation: required('generation'), flavor: values.flavor ?? 'superbfowle',
      tag: values.tag, arch: (values.arch ?? hostArch()) as Arch }
    if (cmd === 'plan') {
      const { formatPreview, previewInstall } = await import('./install-plan.ts')
      const result = await previewInstall(opts, values.save ? store : undefined)
      console.log(values.json ? JSON.stringify(values.save ? result : result.plan, null, 2) : formatPreview(result))
      return null
    }
    return (await import('./provision.ts')).provision(opts, required('confirm'))
  }
  const result = await install()
  if (!result) return
  if (result.phase !== 'selected') return console.log(values.json ? JSON.stringify(result, null, 2) :
    `Stopped at ${result.phase}; the new pair is not selected. Release caller mounts when done. Continue with plan ${result.planId}.`)
  console.log(values.json ? JSON.stringify(result, null, 2) : [
    `Selected ${result.current.slot} (Btrfs ID ${result.current.rootId}) and ${result.current.pin}; boot not tested.`,
    `Receipt: ${result.receiptPath}`,
    `To seed another disk: use --source TOP/${result.reuse.sourceRelativeToTop} (mount this disk's Btrfs subvolid=5 at TOP) and the original machine seed archive.`,
  ].join('\n'))
}

if (process.argv[1]) realpath(process.argv[1]).then(path => {
  if (path === fileURLToPath(import.meta.url)) return main(process.argv.slice(2))
}).catch(error => { console.error(`seedctl: ${error.message}`); process.exitCode = 1 })
