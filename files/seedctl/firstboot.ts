/** Selectively clear basic configuration on a named, quiescent offline Linux root. */
import type { BigIntStats } from 'node:fs'
import { unlink } from 'node:fs/promises'
import { basename, posix } from 'node:path'
import { fdPath, leafStat, sameLeaf, withOfflineRoot } from './offline.ts'

type Action = { id: string; path: `/etc/${string}`; kind: 'file' | 'file-or-symlink'; description: string }
type Selection = Action & { selected: boolean; reason?: string }
type Result = Omit<Selection, 'reason'> & {
  status: 'would-remove' | 'removed' | 'missing' | 'skipped' | 'failed'; reason?: string;
}
type Report = { mode: 'plan' | 'reset'; root: string; mountReadOnly: boolean; entries: Result[]; error?: string }

// Verified against systemd 262's process_locale/keymap/timezone/hostname. A fixed
// allowlist, not the full upstream --reset, nor a list of files auto-recreated at boot.
const catalog: readonly Action[] = [
  { id: 'locale', path: '/etc/locale.conf', kind: 'file', description: 'Primary and messages locale (entire locale.conf)' },
  { id: 'vconsole', path: '/etc/vconsole.conf', kind: 'file', description: 'Virtual console configuration (entire vconsole.conf)' },
  { id: 'timezone', path: '/etc/localtime', kind: 'file-or-symlink', description: 'Local timezone file or symlink (not its referent)' },
  { id: 'hostname', path: '/etc/hostname', kind: 'file', description: 'Static hostname' },
]

/** Match only catalog strings, never expand against the filesystem. Excludes win. */
export function selectFirstboot(include: string[], exclude: string[]): Selection[] {
  function validate(patterns: string[], option: string) {
    return patterns.map(pattern => {
      const name = pattern.replace(/^\//, '')
      if (!/^[a-zA-Z0-9._*?-]+(?:\/[a-zA-Z0-9._*?-]+)*$/.test(name) ||
          name.split('/').some(part => part === '.' || part === '..')) {
        throw new Error(`invalid --${option} selector: ${JSON.stringify(pattern)}`)
      }
      const matches = catalog.filter(a => pattern.includes('/')
        ? posix.matchesGlob(a.path.slice(1), name)
        : posix.matchesGlob(a.id, name))
      if (!matches.length) throw new Error(`--${option} selector matches no catalog ID or path: ${JSON.stringify(pattern)}`)
      return matches
    }).flat()
  }
  const included = new Set(validate(include, 'include'))
  const excluded = new Set(validate(exclude, 'exclude'))
  return catalog.map(a => {
    const reason = excluded.has(a) ? 'excluded by --exclude' : included.size && !included.has(a) ? 'not included' : undefined
    return { ...a, selected: !reason, reason }
  })
}

/** Observe or unlink catalog leaves only. The kernel still enforces filesystem/leaf immutability. */
export async function firstboot(mode: 'plan' | 'reset', root: string, include: string[], exclude: string[]): Promise<Report> {
  if (mode === 'reset' && !include.length) throw new Error('reset requires at least one explicit --include selector')
  const selection = selectFirstboot(include, exclude)
  return withOfflineRoot(root, mode === 'reset', false, async ({ etc, mountReadOnly, check }) => {
      const etcFd = fdPath(etc)
      const inspect = (a: Action) => leafStat(`${etcFd}/${basename(a.path)}`)
      const pending: { index: number; before: BigIntStats }[] = []
      const entries: Result[] = []
      for (const a of selection) {
        if (!a.selected) { entries.push({ ...a, status: 'skipped' }); continue }
        const s = await inspect(a)
        if (!s) { entries.push({ ...a, status: 'missing' }); continue }
        if (!(s.isFile() || (a.kind === 'file-or-symlink' && s.isSymbolicLink())) || s.nlink !== 1n) {
          entries.push({ ...a, status: 'skipped', reason: 'not a permitted single-link file type' })
          continue
        }
        pending.push({ index: entries.length, before: s })
        entries.push({ ...a, status: 'would-remove' })
      }
      const report: Report = { mode, root, mountReadOnly, entries }
      if (mode === 'plan') return report
      for (const { index, before } of pending) {
        const a = entries[index]
        try {
          await check()
          const current = await inspect(a)
          if (!current || !sameLeaf(before, current)) {
            throw new Error('leaf changed after reset preflight; review the target again')
          }
          // An exact basename anchored to the held /etc fd. unlink never follows the final component.
          await unlink(`${etcFd}/${basename(a.path)}`)
          a.status = 'removed'
        } catch (error) {
          a.status = 'failed'
          const e = error as NodeJS.ErrnoException
          a.reason = e.code ? `unlink or target recheck failed: ${e.code}` : e.message
          report.error = `Reset stopped at ${a.path}; earlier removals are not rolled back.`
          for (const entry of entries) if (entry.status === 'would-remove') {
            entry.status = 'skipped'
            entry.reason = 'not attempted after reset failed'
          }
          break
        }
      }
      return report
  })
}

/** Keep the dry-run and apply reports directly comparable. */
export function formatFirstboot(report: Report): string {
  return [
    `Firstboot ${report.mode} for ${JSON.stringify(report.root)}${report.mountReadOnly ? ' (read-only mount)' : ''}`,
    ...report.entries.map(e => `${e.status}  ${e.id}  ${e.path}${e.reason ? `  (${e.reason})` : ''}`),
    ...(report.error ? [report.error] : []),
    'Machine ID, boot policy, accounts and other clone state are unchanged.',
  ].join('\n')
}
