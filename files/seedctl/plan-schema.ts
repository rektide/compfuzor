/** Closed runtime schemas: never treat a parsed JSON object as executable arguments. */
import { btrfsSegment } from './btrfs.ts'
import type { BootFile, Manifest } from './boot.ts'
import { guid } from './devices.ts'
import type { DiskIdentity, Medium } from './disk.ts'
import { imagePath } from './slots.ts'
import * as node from './schema.ts'

/** A decoder `(value, path?)`. The combinators return one that also carries its node; a hand-written one does not. */
export type Schema<T> = ((v: unknown, p?: string) => T) & { readonly node?: node.Node }
const named = <T>(name: string, description: string, schema: node.NodeSource): node.Decoder<T> => node.compile(node.name(name, description, schema))
export function text(pattern: RegExp, max = 512): node.Decoder<string> { return node.compile(node.string(pattern, max)) }
export const integer = (min: number, max: number = Number.MAX_SAFE_INTEGER): node.Decoder<number> => node.compile(node.integer(min, max))
export const literal = <const T extends string | number | boolean | null>(...choices: T[]): node.Decoder<T> => node.compile(node.literal(...choices))
export const nullable = <T>(schema: Schema<T>): node.Decoder<T | null> => node.compile(node.nullable(schema))
export const array = <T>(schema: Schema<T>, min: number, max: number): node.Decoder<T[]> => node.compile(node.array(schema, min, max))
export function record<S extends Record<string, Schema<unknown>>>(shape: S): node.Decoder<{ [K in keyof S]: ReturnType<S[K]> }> { return node.compile(node.record(shape)) }
export const uuid: node.Decoder<string> = named('uuid', 'a lowercase UUID, as the tool prints it', text(new RegExp(guid.source)))
export const sha256: node.Decoder<string> = named('sha256', 'a lowercase hex SHA-256 digest', text(/^[0-9a-f]{64}$/))
export const u64: node.Decoder<string> = named('u64', 'an unsigned 64-bit integer as a decimal string without a leading zero', text(/^[1-9]\d{0,19}$/))
export const segment: node.Decoder<string> = named('segment', 'one Btrfs-safe path segment', text(btrfsSegment))
// Checked per segment under a `path` default, which no string node carries; the schema states the same rule as one pattern.
const pathSegment = btrfsSegment.source.replace(/^\^/, '').replace(/\$$/, '')
export const relativePath: node.Decoder<string> = named('relativePath', 'a relative path of Btrfs-safe segments', node.custom({ type: 'string', maxLength: 1024,
  pattern: `^(?:${pathSegment})(?:/${pathSegment})*$` }, (v, p = 'path') => {
  if (typeof v !== 'string' || v.length > 1024 || v.split('/').some(s => !btrfsSegment.test(s))) return node.invalid(p)
  return v
}, 'path/to/entry'))
const imageName = (ro: boolean) => named<string>(ro ? 'generationPath' : 'slotPath', 'typed, versioned image path',
  node.custom({ type: 'string', maxLength: 1024, pattern: '^image/[^/]+/(amd64|arm64)/[0-9]{8}[^/]*$' }, (v, p = 'path') => {
    try { const path = relativePath(v, p); imagePath(path, ro); return path } catch { return node.invalid(p) }
  }, `image/desktop/amd64/20261122${ro ? '-ro' : ''}`))
export const slotPath: node.Decoder<string> = imageName(false)
export const generationPath: node.Decoder<string> = imageName(true)
const hardware = node.name('hardwareMedium', 'a physical disk, identified by its WWN or by serial and model, with its USB LUN instance', node.refine<Extract<Medium, { kind: 'hardware' }>>(record({
  kind: literal('hardware'), wwn: nullable(text(/^[!-~]+$/)), serial: nullable(text(/^[!-~]+$/)),
  model: nullable(text(/^[ -~]+$/)), transport: nullable(text(/^[ -~]+$/)), instance: nullable(text(/^\d+:\d+:\d+$/)) }), m =>
    // Only a USB disk reports a LUN instance, and a saved medium that claims one otherwise can never bind.
    Boolean(m.wwn || m.serial && m.model) && (m.instance === null || m.transport === 'usb')))
const loop = node.name('loopMedium', 'a loop device, identified by its backing device, inode and birth time', record({ kind: literal('loop'),
  backingDevice: text(/^\d+:\d+$/), inode: u64, birthNs: u64 }))
// Any other `kind` is read as hardware, so the refusal names the field that is wrong.
const medium = node.union('kind', [['hardware', hardware], ['loop', loop]], 'hardware')
const partition = node.name('diskPartition', 'one GPT partition of the identified disk', record({ type: uuid, partuuid: uuid, fs: nullable(text(/^[a-z0-9_+-]+$/)),
  uuid: nullable(text(/^[a-z0-9-]+$/)), bytes: integer(1), start: integer(0) }))
const disk = node.record({ medium, bytes: integer(1), logicalSector: integer(512, 65536), physicalSector: integer(512, 65536), gpt: nullable(uuid),
  partitions: node.array(partition, 0, 128) }, 'disk')
export const diskIdentity: node.Decoder<DiskIdentity> = named('diskIdentity', 'the durable identity of a whole disk and its partitions', node.refine<DiskIdentity>(disk, d =>
  !((!d.gpt && d.partitions.length) || d.partitions.some((part, i, a) => part.start * 512 + part.bytes > d.bytes ||
    (i > 0 && a[i - 1].start * 512 + a[i - 1].bytes > part.start * 512)) || new Set(d.partitions.map(s => s.partuuid)).size !== d.partitions.length)))
export const bootFile: node.Decoder<BootFile> = named('bootFile', 'one staged boot file with its size and digest', record({ path: relativePath, bytes: integer(1, 1024 ** 3), sha256 }))
export const bootManifest: node.Decoder<Manifest> = named('bootManifest', 'the closed manifest of a boot bundle', record({ id: text(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,122}\.conf$/), kernel: segment,
  entry: bootFile, artifacts: array(bootFile, 4, 35), image: record({ modules: relativePath, kernel: bootFile, loader: bootFile }) }))
