#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { realpath } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Arch } from './devices.ts'

const usage = `Usage: seedctl COMMAND [options]

  status --live    Compare the running root and entry with the defaults.
  plan             Inspect a mounted blank target and first-install inputs.
  provision        Install and select the first root/UEFI pair on that target.

See seedctl COMMAND --help for details.`
const statusHelp = `Usage: seedctl status --live [--json]

Compare the running root and boot entry with the Btrfs and loader defaults.
Missing observations are reported as unknown. Status does not mount the ESP.
Exit 0 means the report was produced; read the comparisons for the result.`
const firstHelp = (cmd: string) => `Usage: seedctl ${cmd} --disk DEVICE --top PATH --esp PATH \\
  --source SNAPSHOT --boot BUNDLE --entry FILE.conf --generation YYYYMMDD${cmd === 'provision' ? ' \\\n  --confirm GPT-DISK-UUID' : ''} [--arch amd64|arm64] [--flavor NAME] [--json]

  --disk         Whole GPT disk (prefer /dev/disk/by-id); BIOS/ESP/swap/arch-root types.
  --top          Already-mounted writable Btrfs subvolid=5, blank with default ID 5.
  --esp          Already-mounted writable blank vfat ESP on that same disk.
  --source       Trusted immutable Btrfs RO snapshot or retained RO receive (not /).
  --boot         Trusted staged boot root: loader/entries/FILE.conf and its referenced
                 linux/initrd paths. The entry needs title, version, and no cmdline.
                 Supply a matching generic initrd. Kernel bytes, modules, and the
                 systemd-boot EFI binary must also be in the immutable source.
  --entry        Exact basename including .conf; unrelated boot files are ignored.
  --generation   Date for the canonical writable root slot.
  --arch         Architecture, defaults to the host (amd64 or arm64).
  --flavor       Canonical root slot scheme flavor, defaults to superbfowle.
  --json         Output the checked plan or the selected-pair receipt as JSON.
${cmd === 'provision' ? '  --confirm      Exact GPT disk UUID printed by plan (root required).\n' : ''}
Keep source, bundle and target mounts quiescent. Requires btrfs, repart and identity.sh
in PATH. No format, mount, firmware variables, BIOS bootloader, or retry. Existing
target data is refused; the new writable clone gets a replacement /etc/fstab.
${cmd === 'plan' ? 'Plan is observational; it does not send a stream, write a plan file or prove boot.' : 'An interruption retains evidence under TOP/.seedctl-first-install/; inspect the\ncheckpoint and any pending selectors before booting. Success does not prove boot.'}`

const helpArg = { type: 'boolean', short: 'h' } as const
const jsonArg = { type: 'boolean' } as const
const pathArg = { type: 'string' } as const

/** Dispatch a command only after strict parsing; help does not probe the host. */
async function main(args: string[]): Promise<void> {
  const [cmd, ...rest] = args
  if ((!cmd || cmd === '--help' || cmd === '-h') && !rest.length) return console.log(usage)
  if (cmd === 'status') {
    const { values } = parseArgs({ args: rest, options: { live: { type: 'boolean' }, json: jsonArg, help: helpArg } })
    if (values.help) return console.log(statusHelp)
    if (!values.live) throw new Error(statusHelp)
    const [{ collectLive }, { report, format }] = await Promise.all([import('./live.ts'), import('./status.ts')])
    const result = report(await collectLive())
    return console.log(values.json ? JSON.stringify(result, null, 2) : format(result))
  }
  if (cmd !== 'plan' && cmd !== 'provision') throw new Error(usage)
  const { values, tokens } = parseArgs({ args: rest, tokens: true, options: {
    disk: pathArg, top: pathArg, esp: pathArg, source: pathArg, boot: pathArg, entry: pathArg,
    generation: pathArg, arch: pathArg, flavor: pathArg, json: jsonArg, help: helpArg,
    ...(cmd === 'provision' ? { confirm: pathArg } : {}),
  } })
  if (values.help) return console.log(firstHelp(cmd))
  const seen = new Set<string>()
  for (const token of tokens) if (token.kind === 'option') {
    if (seen.has(token.name)) throw new Error(`duplicate --${token.name}`)
    seen.add(token.name)
  }
  function required(key: 'disk' | 'top' | 'esp' | 'source' | 'boot' | 'entry' | 'generation' | 'confirm') {
    const value = values[key]
    if (typeof value !== 'string' || !value) throw new Error(`missing --${key}; see seedctl ${cmd} --help`)
    return value
  }
  const opts = { disk: required('disk'), top: required('top'), esp: required('esp'), source: required('source'),
    boot: required('boot'), entry: required('entry'), generation: required('generation'), flavor: values.flavor ?? 'superbfowle',
    arch: (values.arch ?? (process.arch === 'x64' ? 'amd64' : process.arch)) as Arch }
  const { formatPlan, inspectInstall, provision } = await import('./provision.ts')
  if (cmd === 'plan') {
    const { plan } = await inspectInstall(opts)
    return console.log(values.json ? JSON.stringify(plan, null, 2) : formatPlan(plan))
  }
  const result = await provision(opts, required('confirm'))
  console.log(values.json ? JSON.stringify(result, null, 2) : [
    `Selected ${result.current.slot} (Btrfs ID ${result.current.rootId}) and ${result.current.pin}; boot not tested.`,
    `Receipt: ${result.receiptPath}`,
    `To seed another disk: use --source TOP/${result.reuse.sourceRelativeToTop} (mount this disk's Btrfs subvolid=5 at TOP),`,
    `--boot this disk's mounted ESP, and --entry ${result.reuse.entry}.`,
  ].join('\n'))
}

if (process.argv[1]) realpath(process.argv[1]).then(path => {
  if (path === fileURLToPath(import.meta.url)) return main(process.argv.slice(2))
}).catch(error => { console.error(`seedctl: ${error.message}`); process.exitCode = 1 })
