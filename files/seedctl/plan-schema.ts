/** Closed runtime schemas: never treat a parsed JSON object as executable arguments. */
import { btrfsSegment } from './btrfs.ts'
import type { BootFile, Manifest } from './boot.ts'
import { guid } from './devices.ts'
import type { DiskIdentity } from './disk.ts'

export type Schema<T> = (v: unknown, p?: string) => T
const invalid = (p: string): never => { throw new Error(`invalid/unsupported saved plan schema at ${p}`) }
export function text(pattern: RegExp, max = 512): Schema<string> {
  return (v, p = 'value') => typeof v === 'string' && v.length <= max && pattern.test(v) ? v : invalid(p)
}
export const integer = (min: number, max: number = Number.MAX_SAFE_INTEGER): Schema<number> =>
  (v, p = 'value') => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : invalid(p)
export const literal = <const T extends string | number | boolean | null>(...choices: T[]): Schema<T> =>
  (v, p = 'value') => choices.includes(v as T) ? v as T : invalid(p)
export const nullable = <T>(schema: Schema<T>): Schema<T | null> => (v, p) => v === null ? null : schema(v, p)
export const array = <T>(schema: Schema<T>, min: number, max: number): Schema<T[]> =>
  (v, p = 'value') => Array.isArray(v) && v.length >= min && v.length <= max ? v.map((s, i) => schema(s, `${p}[${i}]`)) : invalid(p)
export function record<S extends Record<string, Schema<unknown>>>(shape: S): Schema<{ [K in keyof S]: ReturnType<S[K]> }> {
  return (v, p = 'intent') => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return invalid(p)
    const obj = v as Record<string, unknown>, keys = Object.keys(shape)
    if (Object.keys(obj).length !== keys.length || keys.some(k => !Object.hasOwn(obj, k))) return invalid(p)
    return Object.fromEntries(keys.map(k => [k, shape[k](obj[k], `${p}.${k}`)])) as { [K in keyof S]: ReturnType<S[K]> }
  }
}
export const uuid: Schema<string> = text(new RegExp(guid.source))
export const sha256: Schema<string> = text(/^[0-9a-f]{64}$/)
export const u64: Schema<string> = text(/^[1-9]\d{0,19}$/)
export const segment: Schema<string> = text(btrfsSegment)
export const relativePath: Schema<string> = (v, p = 'path') => {
  if (typeof v !== 'string' || v.length > 1024 || v.split('/').some(s => !btrfsSegment.test(s))) return invalid(p)
  return v
}
const hardware = record({ kind: literal('hardware'), wwn: nullable(text(/^[!-~]+$/)), serial: nullable(text(/^[!-~]+$/)),
  model: nullable(text(/^[ -~]+$/)), transport: nullable(text(/^[ -~]+$/)) })
const loop = record({ kind: literal('loop'), backingDevice: text(/^\d+:\d+$/), inode: u64, birthNs: u64 })
const partition = record({ type: uuid, partuuid: uuid, fs: nullable(text(/^[a-z0-9_+-]+$/)), uuid: nullable(text(/^[a-z0-9-]+$/)), bytes: integer(1), start: integer(0) })
const disk = record({ medium: (v: unknown, p?: string) => {
  if ((v as { kind?: string } | null)?.kind === 'loop') return loop(v, p)
  const m = hardware(v, p)
  return m.wwn || m.serial && m.model ? m : invalid(p ?? 'medium')
}, bytes: integer(1), logicalSector: integer(512, 65536), physicalSector: integer(512, 65536), gpt: nullable(uuid), partitions: array(partition, 0, 128) })
export const diskIdentity: Schema<DiskIdentity> = (v, p = 'disk') => {
  const d = disk(v, p)
  if ((!d.gpt && d.partitions.length) || d.partitions.some((part, i, a) => part.start * 512 + part.bytes > d.bytes ||
      (i > 0 && a[i - 1].start * 512 + a[i - 1].bytes > part.start * 512)) ||
      new Set(d.partitions.map(s => s.partuuid)).size !== d.partitions.length) return invalid(p)
  return d
}
export const bootFile: Schema<BootFile> = record({ path: relativePath, bytes: integer(1, 1024 ** 3), sha256 })
export const bootManifest: Schema<Manifest> = record({ id: text(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,122}\.conf$/), kernel: segment,
  entry: bootFile, artifacts: array(bootFile, 4, 35), image: record({ modules: relativePath, kernel: bootFile, loader: bootFile }) })
