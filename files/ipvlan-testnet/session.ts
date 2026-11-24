import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, mkdir, open, readFile, readlink, realpath, rmdir, unlink } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { constants as os, release } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Options, Side } from './model.ts';
import { parentDevice, peerDevice } from './model.ts';

export type Identity = { user: string; net: string };
type Target = { pid: number; ns: Identity };
export type Session = { version: 1; origin: Identity; node: Target; peer?: Target };
export type State = { root: string; dir: string; socket: string; log: string };
type Runner = (side: Side, argv: string[]) => Promise<string>;

const noFollowDir = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
const fdPath = (fd: number) => `/proc/self/fd/${fd}`;
const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const isExists = (error: unknown) => (error as NodeJS.ErrnoException).code === 'EEXIST';
const uid = () => process.geteuid?.();

export function nonRootLinux() {
  if (process.platform !== 'linux' || !uid()) throw new Error('run this kit on Linux as an ordinary user, never sudo or root');
}

export async function identity(pid: string | number = 'self'): Promise<Identity> {
  const [user, net] = await Promise.all(['user', 'net'].map(kind => readlink(`/proc/${pid}/ns/${kind}`)));
  return { user, net };
}

export async function privateDirectory(path: string) {
  const info = await lstat(path);
  if (!info.isDirectory() || info.uid !== uid() || (info.mode & 0o777) !== 0o700) {
    throw new Error(`expected a private (0700) directory owned by the current user: ${path}`);
  }
  return path;
}

export async function requireDriver(kind: 'veth' | 'ipvlan') {
  // RTM_NEWLINK can request a missing driver from the host kernel. Do not
  // deliberately trigger module loading; require a visible module or builtin.
  try { await access(`/sys/module/${kind}`); return; }
  catch (error) { if (!isMissing(error)) throw error; }
  const builtins = await readFile(`/lib/modules/${release()}/modules.builtin`, 'utf8').catch(error => {
    if (isMissing(error)) return '';
    throw error;
  });
  if (!builtins.split('\n').some(path => path.endsWith(`/${kind}.ko`))) {
    throw new Error(`${kind} is not visible as loaded or built in; the lab will not load host kernel modules`);
  }
}

export async function statePaths(options: Options, preview = false): Promise<State | undefined> {
  const base = options.stateDir ?? process.env.XDG_RUNTIME_DIR;
  if (!base && preview) return undefined;
  if (!base) throw new Error('XDG_RUNTIME_DIR is unset; pass --state-dir with an existing private directory');
  const resolved = await privateDirectory(await realpath(base));
  const boot = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim();
  if (!/^[a-f0-9-]{36}$/.test(boot)) throw new Error('could not identify this Linux boot');
  const root = join(resolved, `ipvlan-testnet-${boot}`);
  const dir = join(root, options.name);
  return { root, dir, socket: join(dir, 'control.sock'), log: join(dir, 'keeper.log') };
}

export async function stateRoot(state: State, create: boolean) {
  if (create) await mkdir(state.root, { mode: 0o700 }).catch(error => { if (!isExists(error)) throw error; });
  try {
    await privateDirectory(state.root);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

function same(a: Identity, b: Identity) { return a.user === b.user && a.net === b.net; }
function valid(id: Identity | undefined): id is Identity {
  return !!id && /^user:\[\d+\]$/.test(id.user) && /^net:\[\d+\]$/.test(id.net);
}
function targetOk(target: Target | undefined): target is Target {
  return !!target && Number.isSafeInteger(target.pid) && target.pid > 1 && valid(target.ns);
}

export function assertSession(session: Session, origin: Identity) {
  if (session?.version !== 1 || !valid(origin) || !valid(session.origin) || !same(session.origin, origin) ||
      !targetOk(session.node) || session.node.ns.net === origin.net || session.node.ns.user === origin.user ||
      (session.peer && (!targetOk(session.peer) || session.peer.ns.user !== session.node.ns.user ||
       session.peer.ns.net === origin.net || session.peer.ns.net === session.node.ns.net || session.peer.pid === session.node.pid))) {
    throw new Error('keeper did not identify an isolated lab belonging to this caller namespace');
  }
}

async function rpc(state: State, request: 'status' | 'stop'): Promise<Session | undefined> {
  let fd: FileHandle;
  try { fd = await open(await privateDirectory(state.dir), noFollowDir); }
  catch (error) { if (isMissing(error)) return undefined; throw error; }
  try {
    const path = join(fdPath(fd.fd), 'control.sock');
    try {
      const info = await lstat(path);
      if (!info.isSocket() || info.uid !== uid()) throw new Error(`not a lab control socket: ${state.socket}`);
    } catch (error) { if (isMissing(error)) return undefined; throw error; }
    return await new Promise<Session>((ok, fail) => {
      const socket = createConnection(path);
      socket.setEncoding('utf8');
      socket.on('connect', () => socket.write(`${request}\n`));
      socket.setTimeout(1500, () => socket.destroy(new Error('lab keeper did not respond')));
      socket.on('error', fail);
      let reply = '';
      socket.on('data', text => {
        reply += text;
        if (reply.length > 2048) socket.destroy(new Error('invalid lab keeper response'));
      });
      socket.on('end', () => {
        try { ok(JSON.parse(reply)); } catch (error) { fail(new Error('invalid lab keeper response', { cause: error })); }
      });
    }).catch(error => {
      if (isMissing(error) || (error as NodeJS.ErrnoException).code === 'ECONNREFUSED') return undefined;
      throw error;
    });
  } finally { await fd.close(); }
}

export async function status(state: State) {
  const session = await rpc(state, 'status');
  if (session) assertSession(session, await identity());
  return session;
}

export function showState(state: State, session: Session | undefined) {
  return { active: !!session, ready: !!session?.peer, state: state.dir, log: state.log, session };
}

export async function start(state: State, entry: string) {
  const active = await status(state);
  if (active?.peer) return active;
  try { await mkdir(state.dir, { mode: 0o700 }); }
  catch (error) {
    if (isExists(error)) throw new Error(`lab not ready or stale: ${state.dir}; inspect keeper.log and run down before retrying`);
    throw error;
  }
  const origin = await identity();
  const dir = await open(state.dir, noFollowDir);
  try {
    const log = await open(state.log, 'wx', 0o600);
    try {
      const child = spawn('unshare', ['--user', '--map-root-user', '--net', '--', process.execPath, entry,
        '__keeper', JSON.stringify(origin)], { detached: true, stdio: ['ignore', log.fd, log.fd, dir.fd] });
      // Do not rely on a saved PID for signalling. A failed startup leaves a log for down to recover.
      let failure: Error | undefined;
      child.on('error', error => { failure = error; });
      child.on('exit', (code, signal) => { failure = new Error(`keeper exited (${code ?? signal})`); });
      child.unref();
      for (let n = 0; n < 100; n++) {
        const session = await status(state);
        if (session?.peer) return session;
        if (failure) throw failure;
        await delay(50);
      }
      throw new Error('timed out waiting for the keeper');
    } catch (error) {
      throw new Error(`cannot start lab; inspect ${state.log}, then run down`, { cause: error });
    } finally { await log.close(); }
  } finally { await dir.close(); }
}

export async function stop(state: State) {
  const active = await status(state);
  if (active) {
    await rpc(state, 'stop');
    for (let n = 0; n < 100; n++) {
      const current = await identity(active.node.pid).catch(error => {
        if (isMissing(error) || (error as NodeJS.ErrnoException).code === 'ESRCH') return undefined;
        throw error;
      });
      if (!current || !same(current, active.node.ns)) break;
      if (n === 99) throw new Error(`keeper did not stop; inspect ${state.log}`);
      await delay(50);
    }
  }
  try { await privateDirectory(state.dir); }
  catch (error) { if (isMissing(error)) return; throw error; }
  // No PID-file signalling, namespace deletion command, recursive cleanup or symlink following.
  for (const [path, kind] of [[state.socket, 'socket'], [state.log, 'file']] as const) {
    try {
      const info = await lstat(path);
      if (info.uid !== uid() || !(kind === 'socket' ? info.isSocket() : info.isFile())) {
        throw new Error(`refusing to remove non-lab state: ${path}`);
      }
      await unlink(path);
    } catch (error) { if (!isMissing(error)) throw error; }
  }
  await rmdir(state.dir);
}

function capture(command: string, args: string[], inherited: number[] = []) {
  return new Promise<string>((ok, fail) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe', ...inherited], timeout: 3000 });
    let stdout = '', stderr = '';
    child.stdout?.setEncoding('utf8').on('data', text => { stdout += text; });
    child.stderr?.setEncoding('utf8').on('data', text => { stderr += text; });
    child.once('error', fail);
    child.once('close', (code, signal) => {
      if (code === 0) ok(stdout);
      else fail(new Error(`${command} ${args.join(' ')} failed (${code ?? signal}): ${stderr.trim() || 'no stderr'}`));
    });
  });
}

async function pin(pid: number, kind: keyof Identity, expected: string) {
  const fd = await open(`/proc/${pid}/ns/${kind}`, constants.O_RDONLY);
  try {
    if (await readlink(fdPath(fd.fd)) !== expected) throw new Error(`namespace changed; refusing to enter ${pid}/${kind}`);
    return fd;
  } catch (error) { await fd.close(); throw error; }
}

export async function keeper(origin: Identity, entry: string) {
  const node = { pid: process.pid, ns: await identity() };
  const session: Session = { version: 1, origin, node };
  assertSession(session, origin);
  if (uid() !== 0) throw new Error('keeper did not enter its new user namespace');
  const path = join(fdPath(3), 'control.sock'); // staging caller supplied an open private session directory
  const dir = await lstat(`${fdPath(3)}/.`);
  if (!dir.isDirectory() || dir.uid !== 0 || (dir.mode & 0o777) !== 0o700) throw new Error('invalid keeper directory');

  const peer = spawn('unshare', ['--net', '--', process.execPath, entry, '__peer', JSON.stringify(node.ns)],
    { stdio: ['pipe', 'pipe', 'inherit'] });
  let stopping = false;
  const server = createServer(socket => {
    socket.setTimeout(1500, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.setEncoding('utf8');
    let request = '';
    socket.on('data', text => {
      request += text;
      if (request === 'status\n' || request === 'stop\n') {
        socket.end(`${JSON.stringify(session)}\n`, request === 'stop\n' ? shutdown : undefined);
      } else if (request.includes('\n') || request.length > 16) socket.destroy();
    });
  });
  function shutdown() {
    stopping = true;
    if (server.listening) server.close();
    peer.stdin.end();
  }
  process.once('SIGTERM', shutdown);
  process.once('SIGHUP', shutdown);
  process.once('SIGINT', shutdown);
  peer.once('exit', shutdown);
  // Listen before touching links. If the launcher was interrupted and its session directory
  // removed, binding under the pinned directory FD fails, even if a newer up reuses the name.
  try {
    const ready = new Promise<Identity>((ok, fail) => {
      peer.once('error', fail);
      peer.stdin.on('error', fail);
      peer.once('exit', (code, signal) => fail(new Error(`peer keeper exited (${code ?? signal})`)));
      let output = '';
      peer.stdout.setEncoding('utf8').on('data', text => {
        output += text;
        if (output.length > 1024) fail(new Error('invalid peer keeper response'));
        if (output.includes('\n')) {
          try { ok(JSON.parse(output.trim())); } catch (error) { fail(error); }
        }
      });
    });
    const listening = new Promise<void>((ok, fail) => {
      server.once('error', fail);
      server.listen(path, () => {
        if (stopping) shutdown();
        ok();
      });
    });
    const [, peerId] = await Promise.all([listening, ready]);
    const target = { pid: peer.pid ?? -1, ns: peerId };
    assertSession({ ...session, peer: target }, origin);
    const fd = await pin(target.pid, 'net', target.ns.net);
    try {
      function setup(command: string, args: string[], fds: number[] = []) {
        if (stopping) throw new Error('keeper stopped before topology was ready');
        return capture(command, args, fds);
      }
      await setup('ip', ['link', 'add', parentDevice, 'type', 'veth', 'peer', 'name', peerDevice]);
      await setup('ip', ['link', 'set', 'dev', peerDevice, 'netns', fdPath(3)], [fd.fd]);
      await setup('ip', ['link', 'set', 'dev', 'lo', 'up']);
      await setup('ip', ['link', 'set', 'dev', parentDevice, 'up']);
      for (const dev of ['lo', peerDevice]) {
        await setup('nsenter', [`--net=${fdPath(3)}`, '--', 'ip', 'link', 'set', 'dev', dev, 'up'], [fd.fd]);
      }
    } finally { await fd.close(); }
    if (stopping) throw new Error('keeper stopped before topology was ready');
    session.peer = target;
  } catch (error) { shutdown(); throw error; }
}

export async function peer(node: Identity) {
  const here = await identity();
  if (!valid(node) || !valid(here) || here.user !== node.user || here.net === node.net || uid() !== 0) {
    throw new Error('peer did not enter its own network namespace');
  }
  console.log(JSON.stringify(here));
  process.stdin.resume(); // parent owns the only writer; keeper crash also releases this namespace
}

export async function inside(expected: Identity, argv: string[]) {
  if (!valid(expected) || !same(expected, await identity()) || uid() !== 0 || !argv[0]) {
    throw new Error('refusing to run without the intended user/net namespace');
  }
  if (typeof process.execve !== 'function') throw new Error('namespace entry needs Linux Node 24+ with process.execve');
  const program = argv[0];
  const candidates = program.includes('/') ? [resolve(program)] :
    (process.env.PATH ?? '/usr/bin:/bin').split(delimiter).map(path => resolve(path, program));
  for (const path of candidates) {
    try {
      await access(path, constants.X_OK);
      if (!(await lstat(await realpath(path))).isFile()) continue;
    } catch { continue; }
    process.execve(path, argv, process.env);
    throw new Error(`execve returned for ${path}`);
  }
  process.exitCode = 127;
  throw new Error(`command not found: ${program}`);
}

async function withTarget<T>(session: Session, side: Side, entry: string, argv: string[],
    run: (args: string[], fds: number[]) => Promise<T>): Promise<T> {
  assertSession(session, await identity());
  const target = session[side];
  if (!session.peer || !target) throw new Error('lab topology is not ready; run up first');
  const user = await pin(target.pid, 'user', target.ns.user);
  try {
    const net = await pin(target.pid, 'net', target.ns.net);
    try {
      // --map-root-user already maps the caller's UID/GID to 0 inside. Its
      // one-ID mapping denies setgroups; don't ask nsenter to change groups.
      const args = ['--preserve-credentials', `--user=${fdPath(3)}`, `--net=${fdPath(4)}`, '--', process.execPath, entry,
        '__inside', JSON.stringify(target.ns), ...argv];
      return await run(args, [user.fd, net.fd]);
    } finally { await net.close(); }
  } finally { await user.close(); }
}

export function captured(session: Session, entry: string): Runner {
  return (side, argv) => withTarget(session, side, entry, argv,
    (args, fds) => capture('nsenter', args, fds));
}

export function inherited(command: string, args: string[], fds: number[] = []) {
  return new Promise<number>((ok, fail) => {
    const child = spawn(command, args, { stdio: ['inherit', 'inherit', 'inherit', ...fds] });
    child.once('error', fail);
    child.once('exit', (code, signal) => ok(code ?? (128 + (signal ? os.signals[signal] : 0))));
  });
}

export function enter(session: Session, side: Side, entry: string, argv: string[]) {
  return withTarget(session, side, entry, argv, (args, fds) => inherited('nsenter', args, fds));
}
