/** Disk truth and untrusted on-disk evidence are reported separately. Never mounts. */
import { readdir, readFile, statfs } from 'node:fs/promises'
import { join } from 'node:path'
import { filesystem, type LocalVolume } from './btrfs.ts'
import { checkArtifact, confined, entryId, exists, inspectPreparedBoot, manifest, stagedFiles, stagingNames, type BootFile, type Manifest } from './boot.ts'
import { command, guid, mountAt, mounts, rejectDescendants, type Mount } from './devices.ts'
import { census, diskHandle, bindDisk, noAutomount, seedParts, type Disk, type Block, type DiskIdentity } from './disk.ts'
import { array, bootFile, bootManifest, integer, record, relativePath, sha256, text, uuid } from './plan-schema.ts'
import { sameData } from './plan-store.ts'
import { legacyState, pinPath } from './seed-profile.ts'
import { diskEpoch, inspectPair, installDir, pairJournal } from './pair.ts'
import type { UpdateStatus } from './update.ts'
import { defaultRoot, object, ordinaryParents, readRecord, seedVolume } from './slots.ts'

const errorText = (e: unknown) => (e as Error).message
const optional = async <T>(p: string, load: () => Promise<T>): Promise<T | null> => (await exists(p)) ? load() : null

export async function mountedPart(path: string, part: Block, fs: 'btrfs' | 'vfat'): Promise<Mount> {
  await noAutomount([path])
  const table = await mounts(), m = mountAt(table, path)
  rejectDescendants(table, path)
  if (path === '/' || m.path !== path || m.root !== '/' || m.fs !== fs) throw new Error(`need an exact existing ${fs} root mount at ${path}`)
  if (fs === 'btrfs') {
    const found = await filesystem(m)
    if (found.dev !== part['maj:min'] || found.uuid !== part.uuid?.toLowerCase() || !m.superOptions.includes('subvolid=5') ||
        await command('btrfs', ['inspect-internal', 'rootid', path]) !== '5') throw new Error(`${path} is not the reviewed Btrfs ID 5 view`)
  } else if (m.dev !== part['maj:min']) throw new Error(`${path} is not the reviewed vfat partition`)
  return m
}

export type BlsState = { pin: string | null; pinFile: boolean; pinKind: 'absent' | 'ambiguous' | 'value'; entries: string[]; ukis: string[] }
export async function blsState(esp: string): Promise<BlsState> {
  const names = async (p: string, match: RegExp) => (await optional(join(esp, p), async () =>
    (await readdir(await confined(esp, p, 'directory'))).filter(n => match.test(n)).sort())) ?? []
  const pinText = await optional(join(esp, pinPath), async () => {
    const p = await confined(esp, pinPath, 'file')
    if ((await exists(p))!.size > 64 * 1024) throw new Error('unreasonably large loader.conf')
    return readFile(p, 'utf8')
  })
  const pins = pinText?.split(/\r?\n/).flatMap(line => /^\s*default\s+(\S+)\s*(?:#.*)?$/i.exec(line)?.slice(1) ?? []) ?? []
  const malformed = pinText?.split(/\r?\n/).filter(line => /^\s*default(?:\s|$)/i.test(line)).length !== pins.length && pinText !== null
  return { pin: pins.length === 1 && !malformed ? pins[0] : null, pinFile: pinText !== null, pinKind: malformed || pins.length > 1 ? 'ambiguous' : pins.length ? 'value' : 'absent',
    entries: await names('loader/entries', /\.conf$/i), ukis: await names('EFI/Linux', /\.efi$/i) } as const
}

export async function storedEvidence(top: Mount, dirs: string[], leaf: string): Promise<Record<string, unknown> | null> {
  await ordinaryParents(top.path, dirs)
  const path = join(top.path, ...dirs, leaf)
  return optional(path, () => readRecord(path, top.id).then(object))
}

type Pair = { slot: string; rootId: number; slotUuid: string; pin: string; entry: string; kernel: string }
const pairFields = record({ slot: relativePath, rootId: integer(256), slotUuid: uuid, pin: text(/^[A-Za-z0-9._+-]+$/),
  entry: relativePath, kernel: text(/^[A-Za-z0-9._+-]+$/) })

/** V1 receipt paths are only relative hints; the grandparent path is never read. */
type V1Readback = { pair: Pair; rel: string; parent: LocalVolume; slot: LocalVolume; boot: Manifest; rootDefault: number; espState: BlsState; selectorsMatch: boolean }
export async function verifyV1(top: Mount, esp: Mount, disk: Disk, receipt: Record<string, unknown>): Promise<V1Readback> {
  const d = seedParts(disk), info = object(receipt.plan), savedTarget = object(info.target), reuse = object(receipt.reuse)
  if (receipt.version !== 1 || receipt.bootTest !== 'not run' || typeof receipt.attempt !== 'string' || !guid.test(receipt.attempt) ||
      typeof receipt.selectedAt !== 'string' || savedTarget.diskUuid !== disk.identity.gpt || reuse.bootOnEsp !== '.') throw new Error('unrecognized or stale v1 selected receipt')
  for (const key of ['bios', 'boot', 'swap', 'root'] as const) {
    const p = object(savedTarget[key]), dev = d[key === 'boot' ? 'esp' : key]
    const part = disk.identity.partitions.find(p => p.partuuid === dev.partuuid?.toLowerCase())!
    if (p.partuuid !== part.partuuid || p.uuid !== part.uuid || p.bytes !== part.bytes) throw new Error('v1 receipt partition binding differs')
  }
  const pair = pairFields(receipt.current), rel = relativePath(reuse.sourceRelativeToTop), entry = entryId(String(reuse.entry))
  if (!/^replication\/[^/]+$/.test(rel) || entry !== pair.pin || pair.entry !== `loader/entries/${entry}` ||
      pair.slot !== info.slot || rel !== info.retained || info.arch !== d.arch || !(pair.slot.startsWith('root/') && pair.slot.split('/').length === 4)) {
    throw new Error('v1 receipt names do not identify one seed slot and retained parent')
  }
  // Historical mounted installs can retain build-tree uid/mode at their subvolume roots.
  // This path only observes, never configures such a root; lineage, RO and bytes still bind it.
  const [slot, parent, rootDefault, espState] = await Promise.all([seedVolume(top.path, join(top.path, pair.slot), false),
    seedVolume(top.path, join(top.path, rel), false), defaultRoot(top.path), blsState(esp.path)])
  const r = object(receipt.received), original = object(info.source)
  if (slot.readOnly || slot.id !== pair.rootId || slot.uuid !== pair.slotUuid || slot.parentUuid !== parent.uuid ||
      !parent.readOnly || !parent.receivedUuid || parent.receivedUuid !== original.sendUuid ||
      (['name', 'id', 'uuid', 'parentUuid', 'receivedUuid', 'sendUuid', 'readOnly'] as const).some(k => r[k] !== parent[k])) throw new Error('v1 slot or immutable received parent binding differs')
  const bundle = await inspectPreparedBoot(join(top.path, rel), join(top.path, pair.slot), esp.path, entry, d.arch)
  const observed = manifest(bundle), recorded = object(info.stagedBoot)
  const files = array((v: unknown) => {
    const { path, bytes, sha256 } = object(v)
    return bootFile({ path, bytes, sha256 })
  }, 4, 35)(recorded.artifacts)
  if (pair.kernel !== bundle.kernel || recorded.id !== entry || recorded.kernel !== bundle.kernel || !sameData(bootFile(recorded.entry), observed.entry) ||
      !sameData(files, observed.artifacts)) throw new Error('v1 boot manifest differs from the observed kernel, entry or payloads')
  for (const f of [observed.entry, ...observed.artifacts]) await checkArtifact(esp.path, f)
  return { pair, rel, parent, slot, boot: observed, rootDefault, espState,
    selectorsMatch: rootDefault === pair.rootId && espState.pinKind === 'value' && espState.pin === entry } as const
}

type ListedVolume = { id: number; receivedUuid: string | null; uuid: string; path: string }
export async function listVolumes(top: string, ro = false): Promise<ListedVolume[]> {
  const raw = await command('btrfs', ['subvolume', 'list', '-u', '-R', ...(ro ? ['-r'] : []), top])
  return raw ? raw.split('\n').map(row => {
    const m = /^ID\s+(\d+)\s+gen\s+\d+\s+top level\s+\d+\s+received_uuid\s+([a-f\d-]+)\s+uuid\s+([a-f\d-]+)\s+path (.*)$/i.exec(row)
    if (!m || !guid.test(m[3]) || (m[2] !== '-' && !guid.test(m[2]))) throw new Error('could not parse Btrfs subvolume evidence')
    return { id: Number(m[1]), receivedUuid: m[2] === '-' ? null : m[2].toLowerCase(), uuid: m[3].toLowerCase(), path: m[4] }
  }) : []
}

const stagedFile = record({ path: text(/^(?:[A-Za-z0-9._+-]+\/)*[A-Za-z0-9._+-]+$/), bytes: integer(1, 1024 ** 3), sha256 })
async function validateReady(top: Mount, esp: Mount, d: Disk, candidate: string, r: Record<string, unknown>) {
  const bind = object(r.binding), slotPath = relativePath(r.slotPath), parentPath = relativePath(bind.sourcePath), staged = object(r.staged)
  const [slot, parent] = await Promise.all([seedVolume(top.path, join(top.path, slotPath)), seedVolume(top.path, join(top.path, parentPath))])
  const stable = ({ generation: _gen, ...rest }: typeof slot) => rest
  const savedTarget = object(r.target), arch = seedParts(d).arch
  if (r.version !== 1 || r.kind !== 'seed-candidate-ready' || r.slotUuid !== candidate || slot.uuid !== candidate ||
      bind.slotPath !== slotPath || savedTarget.diskUuid !== d.identity.gpt || bind.fsUuid !== seedParts(d).root.uuid?.toLowerCase() ||
      !parent.readOnly || slot.readOnly || slot.parentUuid !== parent.uuid || !sameData(stable(slot), bind.slot) || !sameData(parent, bind.source)) {
    throw new Error('prepared slot or RO parent differs from its ready record')
  }
  const boot = bootManifest(r.boot), id = entryId(boot.id), attempt = uuid(r.attempt), names = stagingNames(id, attempt)
  if (names.entry !== staged.temporaryEntry || names.pin !== staged.temporaryPin) throw new Error('unexpected prepared staging names')
  const bundle = await inspectPreparedBoot(join(top.path, parentPath), join(top.path, slotPath), esp.path, id, arch, names.entry)
  const files: BootFile[] = array(stagedFile, 6, 37)(staged.files)
  if (!sameData(manifest(bundle), boot) || !sameData(stagedFiles(bundle, names), files)) throw new Error('prepared boot manifest differs from actual closure')
  for (const f of files) await checkArtifact(esp.path, f)
  // Ready entry is inert and has no published name; verify actual files, not a claimed boot verdict.
  const selectors = await blsState(esp.path)
  if (await defaultRoot(top.path) !== 5 || selectors.pinFile || selectors.entries.length || selectors.ukis.length) {
    throw new Error(`selectors changed since ready (${arch})`)
  }
  return { slotPath, slot, parent, files }
}

type EvidenceObject = Record<string, unknown>
type PairReadback = Awaited<ReturnType<typeof inspectPair>>
type Journal = Awaited<ReturnType<typeof pairJournal>>
type TargetStatus = { mode: 'offline'; disk: { device: string; identity: DiskIdentity | null; mounts: Mount[] } | null;
  truth: { top: Mount | null; esp: Mount | null; defaultRoot: { id: number; path: string | null } | null; espState: BlsState | null;
    readOnlyVolumes: ListedVolume[] | null; capacity: { btrfsAvailableEstimate: number | null; espAvailable: number | null; streamBytes: null } };
  evidence: { legacyClaim: boolean | null; v1: Record<string, EvidenceObject | null> | null; prepared: EvidenceObject[] | null;
    pair: Journal | null; install: Record<string, EvidenceObject | null> | null };
  checked: { selected: V1Readback | PairReadback | null; pending: PairReadback | null; restored: PairReadback | null; boot: 'unknown' }; update: UpdateStatus | null; advice: string; notes: string[];
}
export async function targetStatus(input: { disk: string; top?: string; esp?: string }): Promise<TargetStatus> {
  const notes: string[] = []
  const observe = async <T>(label: string, run: () => Promise<T>): Promise<T | null> => {
    try { return await run() } catch (e) { notes.push(`${label}: ${errorText(e)}`); return null }
  }
  const rows = await census(), table = await mounts()
  const handle = await observe('disk', () => diskHandle(input.disk, rows))
  const disk = handle && await observe('stable identity', () => bindDisk(handle, rows))
  const parts = disk && await observe('layout', async () => seedParts(disk))
  const top = input.top && parts ? await observe('top', () => mountedPart(input.top!, parts.root, 'btrfs')) : null
  const esp = input.esp && parts ? await observe('ESP', () => mountedPart(input.esp!, parts.esp, 'vfat')) : null
  if (!input.top) notes.push('Btrfs selector, retains and on-disk records unknown: supply an already-mounted ID 5 --top')
  if (!input.esp) notes.push('ESP selector and boot bytes unknown: supply an already-mounted --esp; no automount attempted')
  const rawDefault = top && await observe('Btrfs selector', () => command('btrfs', ['subvolume', 'get-default', top.path]))
  const defaultId = rawDefault && Number(/^ID (\d+)/.exec(rawDefault)?.[1]) || null
  const defaultPath = defaultId === 5 ? '/' : rawDefault && /^ID \d+ gen \d+ top level \d+ path (.*)$/.exec(rawDefault)?.[1] || null
  const retains = top && await observe('RO subvolumes', () => listVolumes(top.path, true))
  const espState = esp && await observe('ESP selectors', () => blsState(esp.path))
  const capacity = await Promise.all([top, esp].map(m => m && observe('free space', async () => {
    const s = await statfs(m.path); return s.bavail * s.bsize
  })))
  const names = ['checkpoint', 'pending', 'receipt', 'failure'] as const
  const legacy = top && Object.fromEntries(await Promise.all(names.map(async n => [n, await observe(`v1 ${n}`, () => storedEvidence(top, [legacyState], `${n}.json`))])))
  const v1Claim = top && await observe('legacy claim', async () => Boolean(await exists(join(top.path, legacyState))))
  const journal = top && await observe('pair journal', () => pairJournal(top))
  const install = top && Object.fromEntries(await Promise.all(['checkpoint', 'failure'].map(async n => [n, await observe(`install ${n}`, () => storedEvidence(top, installDir, `${n}.json`))])))
  const checkPair = async (p: NonNullable<Journal['pending']>, expected?: number) => {
    if (!top || !esp || !disk || !parts) return null
    return observe('pair readback', async () => {
      if (p.arch !== parts.arch) throw new Error('recorded pair architecture differs from the disk')
      const result = await inspectPair(top.path, esp.path, p, diskEpoch(disk), !journal?.pending && expected === 3)
      if (expected !== undefined && expected !== result.position) throw new Error('observed selectors do not match the recorded terminal outcome')
      return result
    })
  }
  const pending = journal?.pending ? await checkPair(journal.pending, journal.current ? 3 : journal.restored ? 0 : undefined) : null
  const update = top && disk && parts && journal && (journal.active || journal.current) ?
    await observe('same-machine evidence', async () => (await import('./update.ts')).updateStatus(top, esp, diskEpoch(disk), journal)) : null
  if (update) notes.push(...update.notes)
  const selected = journal?.current && !journal.pending && !journal.switching ? await checkPair(journal.current.intent, 3) : update?.selected ?? null
  const restored = journal?.restored && !journal.pending ? await checkPair(journal.restored.intent, 0) : null
  const v1 = top && esp && disk && journal && !journal.claimed && legacy?.receipt &&
    await observe('v1 selected pair readback', () => verifyV1(top, esp, disk, legacy.receipt!)) || null
  const prepared = top && await observe('prepared evidence', async () => {
    await ordinaryParents(top.path, ['.seedctl', 'prepared'])
    return await optional(join(top.path, '.seedctl/prepared'), async () => Promise.all((await readdir(join(top.path, '.seedctl/prepared'))).slice(0, 128).map(async name => {
      if (!guid.test(name)) return { name, issue: 'unrecognized prepared state' }
      const phases = await Promise.all(['configure', 'stage'].map(async phase => ({ phase,
        ...Object.fromEntries(await Promise.all(['intent', 'complete', 'failure'].map(async n => [n, await observe(`${name} ${phase}/${n}`, () =>
          storedEvidence(top, ['.seedctl', 'prepared', name, phase], `${n}.json`))]))) })))
      const staged = phases[1] as typeof phases[number] & { complete?: Record<string, unknown>; intent?: Record<string, unknown>; failure?: Record<string, unknown> }
      const checked = esp && disk && staged.complete && staged.intent && !staged.failure && staged.complete.attempt === staged.intent.attempt &&
        await observe(`prepared candidate ${name}`, () => validateReady(top, esp, disk, name, staged.complete!)) || null
      return { name, phases, checked }
    }))) ?? []
  })
  const visibleMounts = handle ? table.filter(m => [handle, ...rows.filter(p => p.pkname === handle.name)].some(b =>
    m.dev === b['maj:min'] || m.source === b.name)) : []
  const advice = !handle ? 'Disk unavailable; connect the intended disk and inspect again.' : !top || !esp ? 'Inspect the missing view(s) before drawing conclusions; no mounts were acquired.' :
    !journal ? 'Unreadable or conflicting pair state; do not write or boot based on this report.' :
    journal.switching ? update?.pending ? `Interrupted ${journal.switching.direction}: ${update.pending.position === 0 ? 'original pair' : update.pending.position === update.pending.terminal ? 'destination pair' : 'old kernel + new root bridge'}; do not boot while pending. ${journal.active?.attempt === journal.switching.after.attempt ? 'Recover finish only.' : journal.switchRestored ? 'Recover restore only.' : 'Inspect and explicitly choose recover finish or restore; writer rechecks bridge and device policy.'}` :
      'Pending switch, but selector combination or required closure unrecognized. Do not recover or boot.' :
    journal.pending ? pending ?
      `Pending ${(['unselected', 'root only', 'root + discoverable entry (no pin)', 'both selectors'])[pending.position]}; files and target match. Do not boot while pending. ${journal.current ? 'Recover finish only.' : journal.restored ? 'Recover restore only.' : 'Explicitly inspect and choose recover finish or restore; further preconditions apply.'}` :
      'Pending journal but unrecognized selector combination, target or bytes; do not recover or boot.' :
    journal.current ? selected ? 'Selected pair matches current on-disk evidence; boot not rehearsed.' : 'Current receipt differs from disk; do not boot based on this receipt.' :
    journal.active ? selected ? 'Current selectors and closure match; see previous closure and independent tip separately. Normal boot not assessed.' : 'Current receipt differs from disk; do not boot based on this receipt.' :
    journal.restored ? restored ? 'Restored to unselected ID 5; staged data retained, no prior OS restored.' : 'Restored receipt differs from disk; do not boot based on this receipt.' :
    journal.claimed ? 'Pair claim without pending or terminal evidence. No automatic retry or pair recovery is authorized.' :
    legacy?.pending || legacy?.failure ? 'Interrupted or failed attempt; inspect both observed selectors and records. Do not retry or boot based on evidence alone.' :
    v1 ? (v1.selectorsMatch ? 'Selected pair matches v1 on-disk evidence; boot not rehearsed.' : 'Selector mismatch; do not boot based on this receipt.') :
    v1Claim ? 'Legacy claim present without a verified pair; do not retry or boot.' :
    install?.failure ? 'Install failed without a pending pair; no automatic retry. Inspect checkpoint and actual disk.' :
    install?.checkpoint ? 'Install checkpoint only, not a selected pair. Continuation requires a verified intentional stop and matching acknowledgment in the initiating host store.' :
    prepared?.some(p => 'checked' in p && p.checked) ? 'Staged bytes matched a prepared record; not selected or boot-tested. Activate only after checking the ready candidate.' :
    'No verified pair. This does not establish that the disk is blank or safe to write.'
  return { mode: 'offline', disk: handle ? { device: handle.name, identity: disk?.identity ?? null, mounts: visibleMounts } : null,
    truth: { top, esp, defaultRoot: defaultId === null ? null : { id: defaultId, path: defaultPath }, espState, readOnlyVolumes: retains,
      capacity: { btrfsAvailableEstimate: capacity[0], espAvailable: capacity[1], streamBytes: null } },
    evidence: { legacyClaim: v1Claim, v1: legacy, prepared, pair: journal, install }, checked: { selected: selected ?? v1, pending, restored, boot: 'unknown' }, update, advice, notes }
}
