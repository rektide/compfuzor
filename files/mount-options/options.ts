/** Pure, deliberately lexical mount-option edits; no filesystem or kernel policy. */
const validKey = (key: string) => key.length > 0 && !/[^A-Za-z0-9_.+-]/.test(key)
const safeValue = (value: string) => !/[^!-~]|[,\\"'#;]/.test(value)

export const keyOf = (option: string) => option.split('=', 1)[0]
const validToken = (option: string) => validKey(keyOf(option)) && safeValue(option)

export type Change = { assert: string[]; remove: string[] }
export type OptionPlan = Change & { before: string; after: string; changed: boolean }

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function parseChange(value: unknown): Change {
  if (!record(value) || Object.keys(value).some(key => key !== 'assert' && key !== 'remove')) {
    throw new Error('an option change must contain only assert/remove arrays')
  }
  const array = (field: string, valid: (value: string) => boolean): string[] => {
    if (!Object.hasOwn(value, field)) return []
    const items = value[field]
    if (!Array.isArray(items) || !items.every(item => typeof item === 'string' && valid(item))) {
      throw new Error(`invalid ${field} array: expected plain option ${field === 'assert' ? 'tokens' : 'keys'}`)
    }
    return items
  }
  const remove = array('remove', validKey), asserted = array('assert', validToken)
  const keys = [...asserted.map(keyOf), ...remove]
  if (!keys.length) throw new Error('need at least one asserted token or removed key')
  if (new Set(keys).size !== keys.length) throw new Error('option change has repeated or conflicting keys')
  return { assert: asserted, remove }
}

export function fstabChange(mount: string, change: Change): [string, Change] {
  if (!mount || /[\s\x00-\x1f\x7f#]/.test(mount)) throw new Error('expected a literal fstab mountpoint field')
  return [mount, change]
}

export function parseSpec(value: unknown): Map<string, Change> {
  if (!record(value) || !Object.keys(value).length) throw new Error('expected a nonempty spec keyed by fstab mountpoint')
  return new Map(Object.entries(value).map(([mount, change]) => fstabChange(mount, parseChange(change))))
}

export function optionPlan(before: string, change: Change, source: 'fstab' | 'unit'): OptionPlan {
  const tokens = before ? before.split(',') : []
  if (!tokens.every(validToken)) throw new Error('unsupported option list: expected plain, comma-separated tokens')
  if (source === 'unit' && [before, ...change.assert].some(token => token.includes('%'))) {
    throw new Error('systemd specifiers in Options= are not supported')
  }
  const assertions = new Map(change.assert.map(option => [keyOf(option), option]))
  const remove = new Set(change.remove)
  const seen = new Set<string>(), result: string[] = []
  for (const token of tokens) {
    const key = keyOf(token)
    if (remove.has(key)) continue
    if (!assertions.has(key)) result.push(token)
    else if (!seen.has(key)) {
      result.push(assertions.get(key)!)
      seen.add(key)
    }
  }
  for (const [key, token] of assertions) if (!seen.has(key)) result.push(token)
  if (source === 'fstab' && !result.length) {
    if (remove.has('defaults')) throw new Error('fstab needs a nonempty options field; cannot remove defaults without another option')
    result.push('defaults')
  }
  const after = result.join(',')
  return { ...change, before, after, changed: before !== after }
}

export function planFstab(text: string, changes: ReadonlyMap<string, Change>) {
  const lines = text.split('\n')
  const rows = new Map<string, OptionPlan>()
  for (let i = 0; i < lines.length; i++) {
    // Do not interpret escape sequences in the source or mountpoint fields.
    const line = lines[i], head = /^([ \t]*[^#\s]+[ \t]+)([^\s]+)([ \t]+[^\s]+[ \t]+)([^\s]+)([\s\S]*)$/.exec(line)
    const mount = /^[ \t]*[^#\s]+[ \t]+([^\s]+)/.exec(line)?.[1]
    if (!mount || !changes.has(mount)) continue
    if (!head || head[4].startsWith('#')) throw new Error(`incomplete fstab entry for ${mount}`)
    if (rows.has(mount)) throw new Error(`ambiguous fstab: multiple entries for ${mount}`)
    const plan = optionPlan(head[4], changes.get(mount)!, 'fstab')
    rows.set(mount, plan)
    if (plan.changed) lines[i] = head[1] + head[2] + head[3] + plan.after + head[5]
  }
  for (const mount of changes.keys()) if (!rows.has(mount)) throw new Error(`no fstab entry for ${mount}`)
  return { text: lines.join('\n'), rows: [...rows].map(([target, row]) => ({ target, ...row })) }
}

export function fragmentOptions(text: string): string {
  let mountSeen = false, inMount = false, options: string | undefined
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|\r(?!\n)|\\[ \t]*\r?$/m.test(text)) {
    throw new Error('unsupported unit syntax: control character or line continuation')
  }
  for (const line of text.split('\n')) {
    const trimmed = line.replace(/^[ \t]+|[ \t\r]+$/g, '')
    if (!trimmed || /^[#;]/.test(trimmed)) continue
    if (trimmed.startsWith('[')) {
      if (!/^\[[A-Za-z0-9_.-]+\]$/.test(trimmed)) throw new Error('unsupported unit section header')
      inMount = trimmed === '[Mount]'
      if (inMount && mountSeen) throw new Error('multiple [Mount] sections are not supported')
      mountSeen ||= inMount
    } else if (inMount) {
      const assignment = /^([A-Za-z0-9_.-]+)[ \t]*=[ \t]*(.*)$/.exec(trimmed)
      if (!assignment) throw new Error('unsupported assignment in [Mount]')
      if (assignment[1] === 'Options') {
        if (options !== undefined) throw new Error('multiple Options= assignments are not supported')
        options = assignment[2]
      }
    }
  }
  if (!mountSeen) throw new Error('unit has no [Mount] section')
  return options ?? ''
}
