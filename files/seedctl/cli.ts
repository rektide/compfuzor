#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { collectLive } from './live.ts'
import { report, format } from './status.ts'

const usage = `Usage: seedctl status --live [--json]

Compare the running root and boot entry with the Btrfs and loader defaults.
Missing observations are reported as unknown. Status does not mount the ESP.
Exit 0 means the report was produced; read the comparisons for the result.`

/** Dispatch a command only after strict parsing; help does not probe the host. */
async function main(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    live: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } })
  if (positionals.length > 1 || (positionals.length && positionals[0] !== 'status')) throw new Error(usage)
  if (values.help) return console.log(usage)
  if (positionals[0] !== 'status' || !values.live) throw new Error(usage)
  const result = report(await collectLive())
  console.log(values.json ? JSON.stringify(result, null, 2) : format(result))
}

if (process.argv[1]) realpath(process.argv[1]).then(path => {
  if (path === fileURLToPath(import.meta.url)) return main(process.argv.slice(2))
}).catch(error => { console.error(`seedctl: ${error.message}`); process.exitCode = 1 })
