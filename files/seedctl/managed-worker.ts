/** Internal foreground namespace entrypoint. */
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { ManagedRequest } from './access.ts'

async function main(ns: string, req: ManagedRequest) {
  if (!/^\d+$/.test(ns)) throw new Error('missing originating mount namespace')
  if (req.action === 'inspect') {
    const { formatPreview } = await import('./install-plan.ts')
    const result = await (await import('./managed.ts')).previewManaged(ns, req)
    console.log(req.json ? JSON.stringify(result, null, 2) : `${formatPreview(result)}\nPrivate mounts released.`)
    return
  }
  if (req.action === 'layout') {
    const { applyLayout } = await import('./layout.ts')
    const result = await applyLayout(req.id, req.confirm, req.store, ns)
    console.log(req.json ? JSON.stringify(result, null, 2) : `Layout written (${result.after.gpt}); empty Btrfs default ID 5, no bootable OS.\nReceipt: ${result.receipt}`)
    return
  }
  if (req.action !== 'provision') throw new Error('unknown managed operation')
  const result = await (await import('./managed.ts')).provisionManaged(ns, req)
  console.log(req.json ? JSON.stringify(result, null, 2) : result.phase === 'selected' ?
    `Selected ${result.current.slot} (Btrfs ID ${result.current.rootId}) and ${result.current.pin}; boot not tested.\nReceipt: TOP/${result.receiptRelativePath}. Private mounts released.` :
    `Stopped at ${result.phase}; the new pair is not selected. Private mounts released. Continue with plan ${result.planId}.`)
}

if (process.argv[1]) realpath(process.argv[1]).then(path => {
  if (path === fileURLToPath(import.meta.url)) return main(process.argv[2], JSON.parse(process.argv[3]))
}).catch(error => { console.error(`seedctl: ${error.message}`); process.exitCode = 1 })
