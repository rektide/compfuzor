/** Facts about this boot and configured defaults, not a bootability verdict. */
export interface LiveEvidence {
  kernel: string
  modules: boolean | null
  filesystem: string | null
  uuid: string | null
  root: string | null
  defaultRoot: string | null
  entry: string | null
  defaultEntry: string | null
  notes: string[]
}

type Comparison = 'same' | 'different' | 'unknown'
type LiveReport = LiveEvidence & { comparison: { root: Comparison; entry: Comparison } }

function compare(current: string | null, configured: string | null): Comparison {
  return current && configured ? (current === configured ? 'same' : 'different') : 'unknown'
}

/** A staged update may legitimately differ from the running selection. */
export function report(evidence: LiveEvidence): LiveReport {
  return { ...evidence, comparison: {
    root: compare(evidence.root, evidence.defaultRoot),
    entry: compare(evidence.entry, evidence.defaultEntry),
  } }
}

/** Keep partial observations visible even when boot metadata is inaccessible. */
export function format(s: LiveReport): string {
  return [
    `Running kernel: ${s.kernel} (module directory: ${s.modules === null ? 'unknown' : s.modules ? 'present' : 'missing'})`,
    `Root filesystem: ${s.filesystem ?? 'unknown'}  UUID: ${s.uuid ?? 'unknown'}`,
    `Root: running ${s.root ?? 'unknown'}; Btrfs default ${s.defaultRoot ?? 'unknown'} [${s.comparison.root}]`,
    `Entry: booted ${s.entry ?? 'unknown'}; loader default ${s.defaultEntry ?? 'unknown'} [${s.comparison.entry}]`,
    ...s.notes.map(note => `  ${note}`),
  ].join('\n')
}
