/** Read-only shared-file/budget preflight, then non-overwriting staging. */
import { constants } from 'node:fs'
import { copyFile, mkdir, readdir, statfs } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { checkArtifact, confined, exists, publishNew, writeNew, type BootFile, type Bundle } from './boot.ts'
import { flush } from './slots.ts'

const bytes = (n: number, cluster: number) => Math.ceil(n / cluster) * cluster
export type EspBudget = { cluster: number; available: number; occupied: number; additions: number; reserve: number; requiredFree: number; peakEstimate: number }
export async function switchBudget(esp: string, newFiles: BootFile[] = [], directories = 0, requireSpace = true): Promise<EspBudget> {
  const s = await statfs(esp), cluster = s.bsize, available = s.bavail * cluster
  const additions = newFiles.reduce((n, f) => n + bytes(f.bytes, cluster), 0)
  // Old + new + fallback already occupy total - bfree. Each missing payload
  // is copied once to a same-directory temporary, then renamed, not copied
  // a second time. Count entry/pin temps and possible FAT LFN/directory growth.
  const reserve = (2 + directories + newFiles.length) * cluster + 64 * 1024
  const result = { cluster, available, occupied: (s.blocks - s.bfree) * cluster, additions, reserve,
    requiredFree: additions + reserve, peakEstimate: (s.blocks - s.bfree) * cluster + additions + reserve }
  if (requireSpace && available < result.requiredFree) throw new Error(`insufficient peak ESP space: ${available} free, ${result.requiredFree} required; keep retained pairs`)
  return result
}

export async function planUpdateEsp(esp: string, bundle: Bundle, inert: string): Promise<{ additions: Bundle['payloads']; shared: Bundle['payloads']; budget: EspBudget }> {
  const additions = [], shared = [], dirs = new Set<string>()
  for (const p of [bundle.entry.path, inert]) if (await exists(join(esp, p))) throw new Error(`ESP entry collision: ${p}`)
  for (const f of [...bundle.payloads, ...bundle.loaders]) {
    const parts = f.path.split('/'); let parent = esp
    for (const [i, name] of parts.entries()) {
      const known = (await exists(parent)) ? (await readdir(parent)).find(n => n.toLowerCase() === name.toLowerCase()) : undefined
      const rel = parts.slice(0, i + 1).join('/')
      if (known && known !== name) throw new Error(`case-folded ESP collision: ${rel}`)
      parent = join(parent, name)
      if (i !== parts.length - 1) {
        if (known) await confined(esp, rel, 'directory')
        else dirs.add(rel)
      }
    }
    if (await exists(join(esp, f.path))) { await checkArtifact(esp, f); shared.push(f) }
    else if (bundle.loaders.includes(f)) throw new Error(`canonical EFI loader missing; refusing replacement: ${f.path}`)
    else additions.push(f)
  }
  const budget = await switchBudget(esp, [...additions, bundle.entry], dirs.size)
  return { additions, shared, budget }
}

export async function stageUpdateEsp(esp: string, bundle: Bundle, inert: string, attempt: string, rebind: () => Promise<void>): Promise<EspBudget> {
  const plan = await planUpdateEsp(esp, bundle, inert)
  for (const [i, f] of plan.additions.entries()) {
    await rebind()
    const dir = dirname(f.path)
    await mkdir(join(esp, dir), { recursive: true })
    if (dir !== '.') await confined(esp, dir, 'directory')
    const temporary = join(dir, `.seedctl-${attempt}-${i}.tmp`)
    await copyFile(f.input, join(esp, temporary), constants.COPYFILE_EXCL)
    await checkArtifact(esp, { ...f, path: temporary })
    await publishNew(esp, temporary, f.path)
  }
  await rebind()
  await writeNew(join(esp, inert), bundle.entryBytes)
  await flush(esp)
  for (const f of [...plan.shared, ...plan.additions, { ...bundle.entry, path: inert }]) await checkArtifact(esp, f)
  return plan.budget
}
