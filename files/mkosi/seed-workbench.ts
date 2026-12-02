#!/usr/bin/env node
/** Opening headless experiment, not a seedctl dispatcher command. Trusted, quiescent inputs only. */
import { spawn } from 'node:child_process'
import { access, constants, lstat, readdir, readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const usage = `node files/mkosi/seed-workbench.ts --os DIR --machine DIR --checkout DIR
  [--node HOST_NODE] [--plan] [--extra-vars VARS ...] PLAY.pb [PLAY.pb ...]
  or replace playbooks/vars with --exec -- /guest/command [ARGS ...]

Use native root and two distinct writable Btrfs subvolumes. Prepare empty OS
mountpoints and corresponding real directories in the machine store first.
Runs direct-exec nspawn with private networking and read-only sysfs.
For the scheduler play, pass --extra-vars '{"IO_SCHEDULER_ACTIVATE":false}'.
Use only trusted plays/commands and trees; do not run against them concurrently.`

function run(file: string, args: string[], capture = false): Promise<{ status: number, stdout: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(file, args, { stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' })
    let stdout = ''
    p.stdout?.setEncoding('utf8').on('data', chunk => { stdout += chunk })
    p.once('error', reject)
    p.once('close', (status, signal) => {
      if (status === null) reject(new Error(`${file} interrupted by ${signal}`))
      else resolve({ status, stdout: stdout.trimEnd() })
    })
  })
}

async function readCommand(file: string, args: string[]) {
  const { status, stdout } = await run(file, args, true)
  if (status !== 0) throw new Error(`${file} ${args.join(' ')} failed (exit ${status})`)
  return stdout
}

function inside(root: string, path: string) {
  const rel = relative(root, path)
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

function plainBindPath(path: string) {
  if (/[:\\]/.test(path)) throw new Error(`Unsupported character in bind path: ${path}`)
  return path
}

async function plainDir(path: string) {
  const st = await lstat(path)
  if (!st.isDirectory() || st.uid !== 0 || st.gid !== 0 || (st.mode & 0o022)) {
    throw new Error(`Need a real root:root directory not writable by group/other: ${path}`)
  }
}

async function bindDir(root: string, tree: string) {
  let path = root
  for (const part of tree.split('/')) {
    path = join(path, part)
    await plainDir(path)
  }
  return path
}

async function main() {
  const { values, positionals, tokens } = parseArgs({
    allowPositionals: true, tokens: true,
    options: {
      os: { type: 'string' }, machine: { type: 'string' }, checkout: { type: 'string' },
      node: { type: 'string', default: '/usr/bin/node' }, 'extra-vars': { type: 'string', multiple: true },
      plan: { type: 'boolean' }, exec: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help) return console.log(usage)
  if (!values.os || !values.machine || !values.checkout || !positionals.length) throw new Error(usage)
  const terminator = tokens.findIndex(t => t.kind === 'option-terminator')
  if (values.exec && (values['extra-vars'] || !isAbsolute(positionals[0]) || terminator < 0 ||
    tokens.findIndex(t => t.kind === 'positional') !== terminator + 1)) throw new Error(usage)

  const maps = await Promise.all(['uid', 'gid'].map(kind => readFile(`/proc/self/${kind}_map`, 'utf8')))
  if (process.getuid?.() !== 0 || process.geteuid?.() !== 0 || process.getgid?.() !== 0 || process.getegid?.() !== 0 ||
    maps.some(line => line.trim().split(/\s+/).join(' ') !== '0 0 4294967295')) {
    throw new Error('Run as native root (sudo), not inside a user namespace')
  }

  const [os, machine, checkout, node] = (await Promise.all(
    [values.os, values.machine, values.checkout, values.node].map(p => realpath(p))))
  const roots = [os, machine, checkout]
  for (const [i, a] of roots.entries()) {
    for (const b of roots.slice(i + 1)) {
      if (inside(a, b) || inside(b, a)) throw new Error(`Inputs must not overlap: ${a} and ${b}`)
    }
    plainBindPath(a)
  }
  if (roots.some(root => inside(root, node))) throw new Error('Host Node must be outside the workbench and checkout')
  if (!(await stat(node)).isFile()) throw new Error(`Not a Node executable file: ${node}`)
  await access(node, constants.X_OK)

  for (const root of [os, machine]) {
    await plainDir(root)
    await readCommand('btrfs', ['subvolume', 'show', root])
    if (await readCommand('btrfs', ['property', 'get', '-ts', root, 'ro']) !== 'ro=false') {
      throw new Error(`Need a writable Btrfs subvolume: ${root}`)
    }
  }
  const check = await run(process.execPath, [fileURLToPath(new URL('machine-install.ts', import.meta.url)), 'check-tree', os])
  if (check.status !== 0) throw new Error('OS failed Debian metadata checks')

  const { machineTrees } = await import('../seedctl/seed-profile.ts')
  const binds = []
  for (const tree of machineTrees) {
    const target = await bindDir(os, tree)
    const entries = (await readdir(target)).sort()
    if (entries.length) {
      throw new Error(`Mount /${tree} would hide content in ${target} (${entries.slice(0, 5).join(', ')}); relocate it explicitly before composing`)
    }
    const source = await bindDir(machine, tree)
    binds.push(`--bind=${source}:/${tree}:norbind`)
  }

  const git = ['--no-optional-locks', '-c', `safe.directory=${checkout}`, '-C', checkout]
  if (await readCommand('git', [...git, 'rev-parse', '--show-toplevel']) !== checkout ||
    !(await stat(join(checkout, 'ansible.cfg'))).isFile()) throw new Error(`Not a compfuzor checkout root: ${checkout}`)
  for (const play of values.exec ? [] : positionals) {
    if (isAbsolute(play) || play.startsWith('-') || !play.endsWith('.pb')) throw new Error(`Expected relative .pb path: ${play}`)
    const file = await realpath(join(checkout, play))
    if (!inside(checkout, file) || !(await stat(file)).isFile()) throw new Error(`Play not a file in checkout: ${play}`)
  }

  const args = [
    '--quiet', `--directory=${os}`, '--settings=no', '--register=no',
    '--private-users=no', '--private-users-ownership=off', '--private-network',
    '--drop-capability=CAP_SYS_ADMIN,CAP_SYS_RAWIO,CAP_SYS_MODULE',
    '--resolv-conf=off', '--timezone=off', '--link-journal=no',
    ...binds, `--bind-ro=${checkout}:/run/compfuzor:norbind`, `--bind-ro=${plainBindPath(node)}:/run/host-node/bin/node`,
    '--setenv=PATH=/run/host-node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    '--setenv=ANSIBLE_HOME=/run/ansible', '--setenv=PYTHONDONTWRITEBYTECODE=1',
    '--', '/bin/sh', '-ec',
    'case ,$(findmnt -nro VFS-OPTIONS --mountpoint /sys), in *,ro,*) ;; *) echo "Refusing writable guest sysfs" >&2; exit 1;; esac\n' +
    'cd /run/compfuzor\nexec "$@"', 'seed-workbench',
  ]
  const commands = values.exec ? [positionals] : positionals.map(play => [
    '/usr/bin/ansible-playbook', '-i', 'localhost,', '-c', 'local',
    ...(values['extra-vars'] ?? []).flatMap(vars => ['--extra-vars', vars]), '--', play,
  ])
  if (values.plan) {
    const revision = await readCommand('git', [...git, 'rev-parse', 'HEAD'])
    const changes = await readCommand('git', [...git, 'status', '--porcelain'])
    return console.log(JSON.stringify({ os, machine, checkout, revision, changes, argv: commands.map(cmd => ['systemd-nspawn', ...args, ...cmd]) }, null, 2))
  }
  for (const [i, command] of commands.entries()) {
    const { status } = await run('systemd-nspawn', [...args, ...command])
    if (status !== 0) {
      const label = values.exec ? command[0] : positionals[i]
      console.error(`seed-workbench: ${label} failed (exit ${status}); workbench left in place`)
      process.exitCode = status
      break
    }
  }
}

if (process.argv[1]) realpath(process.argv[1]).then(path => {
  if (path === fileURLToPath(import.meta.url)) return main()
})
