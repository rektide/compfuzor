#!/usr/bin/env node
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

if (process.argv[1]) realpath(process.argv[1]).then(async path => {
  if (path !== fileURLToPath(import.meta.url)) return
  const { main } = await import('./main.ts')
  process.exitCode = await main(process.argv.slice(2))
}).catch(error => {
  console.error(`mount-options: ${error.message}`)
  process.exitCode = 2
})
