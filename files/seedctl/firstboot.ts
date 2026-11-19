/** Selectively clear basic configuration on a named, quiescent offline Linux root. */
import type { BigIntStats } from 'node:fs'
import { constants } from 'node:fs'
import { lstat, open, readlink, realpath, stat, unlink, type FileHandle } from 'node:fs/promises'
import { basename, isAbsolute, posix, resolve } from 'node:path'
import { below, mounts, rejectDescendants } from './devices.ts'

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

const dirFlags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
const fdPath = (dir: FileHandle) => `/proc/self/fd/${dir.fd}`
const sameInode = (a: BigIntStats, b: BigIntStats) => a.dev === b.dev && a.ino === b.ino

/** Reject mounted descendants, stacked ancestors, and read-only mounts on apply. */
async function checkMounts(root: string) {
  const table = await mounts()
  rejectDescendants(table, root)
  const ancestors = table.filter(m => m.path === root || below(root, m.path)).sort((a, b) => b.path.length - a.path.length)
  if (!ancestors.length) throw new Error('could not establish the target mount via /proc/self/mountinfo')
  const seen = new Set<string>()
  for (const m of ancestors) {
    if (seen.has(m.path)) throw new Error(`stacked mounts on target path: ${m.path}`)
    seen.add(m.path)
  }
  const owner = ancestors[0]
  return { id: owner.id, readOnly: !owner.options.includes('rw') || !owner.superOptions.includes('rw') }
}

async function identity(dir: FileHandle, expected: string) {
  const [pinned, named, name] = await Promise.all([
    dir.stat({ bigint: true }), lstat(expected, { bigint: true }), readlink(fdPath(dir)),
  ])
  if (!named.isDirectory() || !sameInode(pinned, named) || name !== expected) {
    throw new Error(`directory changed or is an alias: ${expected}`)
  }
  return pinned
}

/** Observe or unlink catalog leaves only. The kernel still enforces filesystem/leaf immutability. */
export async function firstboot(mode: 'plan' | 'reset', root: string, include: string[], exclude: string[]): Promise<Report> {
  if (mode === 'reset' && !include.length) throw new Error('reset requires at least one explicit --include selector')
  const selection = selectFirstboot(include, exclude)
  if (!isAbsolute(root) || resolve(root) !== root || root === '/') {
    throw new Error('--root must be a canonical absolute path to an offline system, not /')
  }
  if (await realpath(root) !== root) throw new Error('--root must not traverse symlinks or use a path alias')
  // Check before even opening /etc so descendant mounts cannot redirect inspection.
  const mount = await checkMounts(root)
  if (mode === 'reset' && mount.readOnly) throw new Error(`target mount is read-only: ${root}`)
  const rootDir = await open(root, dirFlags)
  try {
    const live = await Promise.all(['/', '/etc', '/var'].map(path => stat(path, { bigint: true })))
    const rootStat = await identity(rootDir, root)
    if (live.some(s => sameInode(s, rootStat))) throw new Error('--root aliases the live system')
    const etcDir = await open(`${fdPath(rootDir)}/etc`, dirFlags)
    try {
      const etcPath = `${root}/etc`
      const etcFd = fdPath(etcDir)
      const checkTree = async () => {
        const [current, r, e, passwd, v] = await Promise.all([
          checkMounts(root), identity(rootDir, root), identity(etcDir, etcPath),
          lstat(`${etcFd}/passwd`), lstat(`${fdPath(rootDir)}/var`),
        ])
        if (current.id !== mount.id || (mode === 'reset' && current.readOnly)) throw new Error('target mount changed or is now read-only')
        if (live.some(s => sameInode(s, r) || sameInode(s, e))) throw new Error('--root or its /etc aliases the live system')
        if (e.dev !== r.dev || !passwd.isFile() || !v.isDirectory()) {
          throw new Error('target must have a local ordinary /etc, regular /etc/passwd and ordinary /var directory')
        }
      }
      await checkTree()
      async function inspect(a: Action) {
        const leaf = `${etcFd}/${basename(a.path)}`
        return lstat(leaf, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error
          return null
        })
      }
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
      const report: Report = { mode, root, mountReadOnly: mount.readOnly, entries }
      if (mode === 'plan') return report
      for (const { index, before } of pending) {
        const a = entries[index]
        try {
          await checkTree()
          const current = await inspect(a)
          if (!current || !sameInode(before, current) || before.ctimeNs !== current.ctimeNs || before.nlink !== current.nlink) {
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
    } finally { await etcDir.close() }
  } finally { await rootDir.close() }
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
