/** Root-trusted local plan store. An ID is a content address, not authorization. */
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, lstat, mkdir, open, unlink } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { mountAt, mounts } from './devices.ts'
import { dirFlags, fdPath } from './offline.ts'

export const defaultStore = '/var/lib/seedctl'
export const hash = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex')
export function canonicalData(value: unknown): string {
  if (value === null || ['string', 'boolean'].includes(typeof value) || Number.isSafeInteger(value)) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalData).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalData((value as Record<string, unknown>)[k])}`).join(',')}}`
  throw new Error('non-canonical plan data')
}
export const sameData = (a: unknown, b: unknown): boolean => canonicalData(a) === canonicalData(b)
export type PlanKind = 'first-install' | 'layout'
export type Intent = { version: 1; kind: PlanKind; policyRevision: 1 | 3 }
const prefixes = { 'first-install': 'install-v1', layout: 'layout-v1' } as const
export const planId = (v: Intent): string => `${prefixes[v.kind]}-${hash(canonicalData(v))}`
export function idKind(id: string): PlanKind {
  if (/^install-v1-[0-9a-f]{64}$/.test(id)) return 'first-install'
  if (/^layout-v1-[0-9a-f]{64}$/.test(id)) return 'layout'
  throw new Error('invalid plan ID (expected exact install-v1 or layout-v1 content ID, not a pathname)')
}

export function rootRequired(): void {
  if (process.geteuid?.() !== 0) throw new Error('this operation requires root and a root-trusted host store')
}
export async function trustedDirectory(path: string, create = false): Promise<void> {
  rootRequired()
  if (!isAbsolute(path) || resolve(path) !== path || path === '/' || /[\0-\x1f\x7f]/.test(path)) throw new Error('use a canonical absolute host store directory other than /')
  let at = ''
  const components = path.slice(1).split('/')
  for (const [i, segment] of components.entries()) {
    at += `/${segment}`
    const check = () => lstat(at)
    const st = await check().catch(async (e: NodeJS.ErrnoException) => {
      if (!create || e.code !== 'ENOENT' || i !== components.length - 1) throw e
      await mkdir(at, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e })
      // Persist directory creation as well as subsequent leaves.
      const fd = await open(resolve(at, '..'), dirFlags)
      try { await fd.sync() } finally { await fd.close() }
      return check()
    })
    if (!st.isDirectory() || st.uid !== 0 || (st.mode & 0o022) !== 0) throw new Error(`unsafe host store directory or ancestor: ${at}`)
  }
}

export async function trustedBytes(path: string, cap: number = 256 * 1024): Promise<string> {
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const st = await fd.stat()
    if (!st.isFile() || st.uid !== 0 || st.nlink !== 1 || (st.mode & 0o022) !== 0 || st.size > cap) throw new Error(`unsafe or oversized host record: ${path}`)
    const b = Buffer.alloc(st.size + 1)
    const { bytesRead } = await fd.read(b, 0, b.length, 0)
    if (bytesRead !== st.size) throw new Error(`host record changed while reading: ${path}`)
    return new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, bytesRead))
  } finally { await fd.close() }
}

export async function exclusiveRecord(dir: string, filename: string, text: string, identicalOK = false): Promise<string> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(filename)) throw new Error('invalid host record name')
  await trustedDirectory(dir)
  const fd = await open(dir, dirFlags)
  const tmp = `${fdPath(fd)}/.new-${randomUUID()}`, final = `${fdPath(fd)}/${filename}`
  try {
    const f = await open(tmp, 'wx', 0o600)
    try { await f.writeFile(text); await f.sync() } finally { await f.close() }
    try { await link(tmp, final) } catch (e) {
      if (!identicalOK || (e as NodeJS.ErrnoException).code !== 'EEXIST' || await trustedBytes(final) !== text) throw e
    }
    await unlink(tmp)
    await fd.sync()
    return join(dir, filename)
  } finally {
    try { await unlink(tmp).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e }) }
    finally { await fd.close() }
  }
}

export type SavedPlan<T extends Intent> = { id: string; path: string; intent: T }
export async function savePlan<T extends Intent>(store: string, intent: T, decode: (v: unknown) => T, excludeMountDevs: string[] = []): Promise<SavedPlan<T>> {
  const checked = decode(intent), id = planId(checked)
  const table = await mounts()
  if ([store, join(store, 'plans')].some(path => excludeMountDevs.includes(mountAt(table, path).dev))) throw new Error('host plan store is on the destination; use a store on the initiating host')
  await trustedDirectory(store, true)
  const plans = join(store, 'plans')
  await trustedDirectory(plans, true)
  return { id, path: await exclusiveRecord(plans, `${id}.json`, `${canonicalData(checked)}\n`, true), intent: checked }
}

export async function readPlan<T extends Intent>(store: string, id: string, kind: PlanKind, decode: (v: unknown) => T): Promise<SavedPlan<T>> {
  if (idKind(id) !== kind) throw new Error(`wrong plan kind: expected ${kind}`)
  const plans = join(store, 'plans')
  await trustedDirectory(plans)
  const path = join(plans, `${id}.json`), text = await trustedBytes(path)
  if (`${kind === 'layout' ? 'layout-v1' : 'install-v1'}-${hash(text.endsWith('\n') ? text.slice(0, -1) : text)}` !== id) throw new Error(`plan digest mismatch: ${id}`)
  const intent = decode(JSON.parse(text))
  if (text !== `${canonicalData(intent)}\n` || planId(intent) !== id) throw new Error('saved plan is not canonical or does not match its ID')
  return { id, path, intent }
}
