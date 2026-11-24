/** Closed schemas as data: one immutable node yields a decoder, its canonical form, a skeleton and JSON Schema. */

export type Primitive = string | number | boolean | null
/** A JSON Schema: what `jsonSchema` emits, or what a `custom` node carries. */
export type JsonSchema = Readonly<Record<string, unknown>>
export type UnionCase = { readonly value: Primitive; readonly node: Node }
export type Node =
  | { readonly kind: 'string'; readonly pattern?: RegExp; readonly minLength?: number; readonly maxLength?: number }
  | { readonly kind: 'integer'; readonly min: number; readonly max: number }
  | { readonly kind: 'literal'; readonly choices: readonly Primitive[] }
  | { readonly kind: 'null' }
  | { readonly kind: 'nullable'; readonly item: Node }
  | { readonly kind: 'array'; readonly min: number; readonly max: number; readonly item: Node }
  | { readonly kind: 'record'; readonly path?: string; readonly fields: Readonly<Record<string, Node>> }
  | { readonly kind: 'union'; readonly discriminator: string; readonly otherwise?: Primitive; readonly cases: readonly UnionCase[] }
  | { readonly kind: 'name'; readonly name: string; readonly description: string; readonly item: Node }
  | { readonly kind: 'custom'; readonly schema: JsonSchema; readonly example?: unknown; readonly decode: (v: unknown, p?: string) => unknown }
  | { readonly kind: 'refine'; readonly item: Node; readonly check: (value: never) => boolean }
/** A decoder compiled from a node. `Schema<T>` in plan-schema.ts is the wider type: a hand-written decoder carries no node. */
export type Decoder<T> = ((v: unknown, p?: string) => T) & { readonly node: Node }
/** A node, or a decoder: one that carries a node stands for it. */
export type NodeSource = Node | ((v: unknown, p?: string) => unknown) & { readonly node?: Node }

/** The one refusal every decoder raises; `path` names the value that failed. */
export const invalid = (p: string): never => { throw new Error(`invalid/unsupported saved plan schema at ${p}`) }

/** A frozen object with no `undefined` keys, so a node prints and compares as data. */
const data = <const T extends object>(value: T): T => Object.freeze(Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined))) as T
const bounded = (min: number, max: number, least = 0): void => {
  if (!Number.isSafeInteger(min) || !(max === Infinity || Number.isSafeInteger(max)) || min < least || min > max) {
    throw new Error(`schema bounds must be safe integers with ${least} <= min <= max, not ${min} and ${max}`)
  }
}

/** A string bounded only as stated: the house default of 512 is `text`'s in plan-schema.ts, not the data language's. */
export function string(pattern?: RegExp, maxLength?: number, minLength?: number): Node {
  bounded(minLength ?? 0, maxLength ?? Infinity)
  return data({ kind: 'string', pattern, minLength, maxLength })
}
export function integer(min: number, max: number = Number.MAX_SAFE_INTEGER): Node {
  bounded(min, max, -Number.MAX_SAFE_INTEGER)
  return data({ kind: 'integer', min, max })
}
export const literal = (...choices: readonly Primitive[]): Node => data({ kind: 'literal', choices: Object.freeze([...choices]) })
export const nil = (): Node => data({ kind: 'null' })
export const nullable = (item: NodeSource): Node => data({ kind: 'nullable', item: nodeOf(item) })
export function array(item: NodeSource, min: number, max: number): Node {
  bounded(min, max)
  return data({ kind: 'array', min, max, item: nodeOf(item) })
}
export function record(fields: Record<string, NodeSource>, path?: string): Node {
  if (path !== undefined && !path) throw new Error('a record path names the record when it is the whole document; it cannot be empty')
  return data({ kind: 'record', path, fields: Object.freeze(Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, nodeOf(field)]))) })
}
/** One case per value of `discriminator`. When no case matches, `otherwise` names the case that reads the value, so its refusal names the field that is wrong. */
export function union(discriminator: string, cases: readonly (readonly [Primitive, NodeSource])[], otherwise?: Primitive): Node {
  if (!cases.length || new Set(cases.map(([value]) => value)).size !== cases.length || otherwise !== undefined && !cases.some(([value]) => value === otherwise)) {
    throw new Error(`a schema union needs distinct cases for '${discriminator}', and an otherwise value among them`)
  }
  return data({ kind: 'union', discriminator, otherwise, cases: Object.freeze(cases.map(([value, item]) => data({ value, node: nodeOf(item) }))) })
}
/** A definition key and a one-line description: `$defs` in JSON Schema, and the place a reader looks first. */
export function name(name: string, description: string, item: NodeSource): Node {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new Error(`a schema name is a definition key, not '${name}'`)
  if (!description.trim() || /\r?\n/.test(description)) throw new Error(`schema '${name}' needs a one-line description`)
  return data({ kind: 'name', name, description, item: nodeOf(item) })
}
/** A decoder whose checks are not structural, with the schema that describes it and an example for skeletons. */
export const custom = (schema: JsonSchema, decode: (v: unknown, p?: string) => unknown, example?: unknown): Node =>
  data({ kind: 'custom', schema: Object.freeze({ ...schema }), example, decode })
/** A check beyond structure, run after the item decodes; its refusal is the item's own. */
export const refine = <T>(item: NodeSource, check: (value: T) => boolean): Node => data({ kind: 'refine', item: nodeOf(item), check })
/** A decoder without a node is kept as it is: correct to run, and described only as unknown. */
export const nodeOf = (source: NodeSource): Node => typeof source === 'function' ? source.node ?? custom({}, source) : source

/** Where a node reports when its decoder is called without a path. A wrapper takes its item's. */
const root = (node: Node): string => {
  switch (node.kind) {
    case 'record': return node.path ?? 'intent'
    case 'union': return root(node.cases[0].node)
    case 'nullable': case 'name': case 'refine': return root(node.item)
    default: return 'value'
  }
}
/** Only an omitted path falls back: `''` and `null` are paths a caller may pass, as before. */
const own = (p: string | undefined, fallback: string): string => p === undefined ? fallback : p

const step = (node: Node): (v: unknown, p?: string) => unknown => {
  switch (node.kind) {
    case 'string': {
      const { pattern, minLength, maxLength } = node
      // The pattern is tested last, so a stateful RegExp is left untouched by a length refusal, as before.
      return (v, p = 'value') => typeof v === 'string' && v.length >= (minLength ?? 0) && v.length <= (maxLength ?? Infinity) && (!pattern || pattern.test(v)) ? v : invalid(p)
    }
    case 'integer': {
      const { min, max } = node
      return (v, p = 'value') => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : invalid(p)
    }
    case 'literal': {
      const { choices } = node
      return (v, p = 'value') => choices.includes(v as Primitive) ? v : invalid(p)
    }
    case 'null': return (v, p = 'value') => v === null ? null : invalid(p)
    case 'nullable': {
      const item = step(node.item)
      return (v, p) => v === null ? null : item(v, p)
    }
    case 'array': {
      const { min, max } = node, item = step(node.item)
      return (v, p = 'value') => Array.isArray(v) && v.length >= min && v.length <= max ? v.map((s, i) => item(s, `${p}[${i}]`)) : invalid(p)
    }
    case 'record': {
      const { fields } = node, keys = Object.keys(fields), decoders = keys.map(key => step(fields[key]))
      return (v, p = node.path ?? 'intent') => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return invalid(p)
        const obj = v as Record<string, unknown>
        // Closed keys are checked before any field, so an unknown key is named before a wrong value.
        if (Object.keys(obj).length !== keys.length || keys.some(k => !Object.hasOwn(obj, k))) return invalid(p)
        return Object.fromEntries(keys.map((k, i) => [k, decoders[i](obj[k], `${p}.${k}`)]))
      }
    }
    case 'union': {
      const { discriminator } = node, cases = node.cases.map(c => ({ value: c.value, decode: step(c.node) })), otherwise = cases.find(c => c.value === node.otherwise)
      return (v, p) => {
        const tag = (v as Record<string, unknown> | null | undefined)?.[discriminator]
        const chosen = cases.find(c => c.value === tag) ?? otherwise
        return chosen ? chosen.decode(v, p) : invalid(`${own(p, root(node))}.${discriminator}`)
      }
    }
    case 'name': {
      const item = step(node.item)
      return (v, p) => item(v, p)
    }
    // A custom decoder is a complete decoder: it is called as one, and supplies its own default path.
    case 'custom': return (v, p) => node.decode(v, p)
    case 'refine': {
      const { check } = node, item = step(node.item), fallback = root(node.item)
      return (v, p) => { const decoded = item(v, p); return check(decoded as never) ? decoded : invalid(own(p, fallback)) }
    }
  }
}
/** Compile a node into a decoder that carries it. `T` is the caller's claim about what the node describes. */
export function compile<T = unknown>(node: Node): Decoder<T> { return Object.defineProperty(step(node), 'node', { value: node }) as Decoder<T> }

/** A decoded value as JSON text, record keys in declared order: one document has one form. Refuses as the decoder does. */
export function canonical<T>(node: Node, value: T): string { return JSON.stringify(compile<T>(node)(value)) }

const dialect = 'https://json-schema.org/draft/2020-12/schema'
/** The draft 2020-12 subset these nodes express. A `name` is one `$defs` entry, used by `$ref`; a `refine` is beyond structure and leaves no trace. */
export function jsonSchema(node: Node): JsonSchema {
  const defs = new Map<string, { readonly item: Node; readonly body: JsonSchema; readonly schema: JsonSchema }>()
  const emit = (n: Node): JsonSchema => {
    switch (n.kind) {
      case 'string': return { type: 'string', ...(n.minLength === undefined ? {} : { minLength: n.minLength }), ...(n.maxLength === undefined ? {} : { maxLength: n.maxLength }),
        ...(n.pattern ? { pattern: n.pattern.source } : {}) }
      case 'integer': return { type: 'integer', minimum: n.min, maximum: n.max }
      case 'literal': return { enum: [...n.choices] }
      case 'null': return { type: 'null' }
      case 'nullable': return { anyOf: [emit(n.item), { type: 'null' }] }
      case 'array': return { type: 'array', minItems: n.min, maxItems: n.max, items: emit(n.item) }
      case 'record': return { type: 'object', properties: Object.fromEntries(Object.entries(n.fields).map(([key, field]) => [key, emit(field)])),
        required: Object.keys(n.fields), additionalProperties: false }
      case 'union': return { oneOf: n.cases.map(c => emit(c.node)), discriminator: { propertyName: n.discriminator } }
      case 'custom': return { ...n.schema }
      case 'refine': return emit(n.item)
      case 'name': {
        const prior = defs.get(n.name)
        if (prior) {
          // The same name may be reused for the same node, not for two different ones; the wording is not what is compared.
          if (prior.item !== n.item && JSON.stringify(prior.body) !== JSON.stringify(emit(n.item))) throw new Error(`schema name '${n.name}' describes two different nodes`)
        } else {
          // The name's description leads its definition; a custom schema's own wording yields to it.
          const { description: _wording, ...body } = emit(n.item)
          defs.set(n.name, { item: n.item, body, schema: { description: n.description, ...body } })
        }
        return { $ref: `#/$defs/${n.name}` }
      }
    }
  }
  const schema = emit(node), names = [...defs.keys()].sort((a, b) => a < b ? -1 : a > b ? 1 : 0)
  return { $schema: dialect, ...schema, ...(names.length ? { $defs: Object.fromEntries(names.map(key => [key, defs.get(key)!.schema])) } : {}) }
}

// Tried in order against a pattern: an illustrative stand-in, never a promise that the value decodes.
const samples = ['example', 'name.conf', 'a/b', 'path/to/entry', '1', '0', '7:0', '20260101', '2026-01-01T00:00:00.000Z', '00000000-0000-0000-0000-000000000000',
  '0'.repeat(64), `install-v1-${'0'.repeat(64)}`, 'bridge-00000000-0000-0000-0000-000000000000', '/path', 'A', 'a', '']
const placeholder = ({ pattern, minLength, maxLength }: Extract<Node, { readonly kind: 'string' }>): string => {
  const fits = (s: string): boolean => (maxLength === undefined || s.length <= maxLength) && (minLength === undefined || s.length >= minLength)
  // A copy without the stateful flags, so probing never moves a RegExp the decoder shares.
  const probe = pattern && new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''))
  return samples.find(s => fits(s) && (!probe || probe.test(s))) ?? samples.find(fits) ?? ''
}
/**
 * An example with the node's shape: illustrative, and not necessarily a valid document. A pattern gets the first
 * stand-in that matches it, an array one item or its minimum length, a union its first case, and an undescribed
 * decoder `<undescribed>`.
 */
export function skeleton(node: Node): unknown {
  switch (node.kind) {
    case 'string': return placeholder(node)
    case 'integer': return Math.max(node.min, Math.min(1, node.max))
    case 'literal': return node.choices[0]
    case 'null': return null
    case 'nullable': case 'name': case 'refine': return skeleton(node.item)
    case 'array': return Array.from({ length: Math.max(1, node.min) }, () => skeleton(node.item))
    case 'record': return Object.fromEntries(Object.entries(node.fields).map(([key, field]) => [key, skeleton(field)]))
    case 'union': return skeleton(node.cases[0].node)
    case 'custom': return node.example === undefined ? '<undescribed>' : structuredClone(node.example)
  }
}
