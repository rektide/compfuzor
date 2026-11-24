import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { access, writeFile } from 'node:fs/promises';
import { Readable, Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';

const [launcher, chromium] = process.argv.slice(2);
const display = 'wayland-pithings-smoke';
const socket = `${process.env.XDG_RUNTIME_DIR}/${display}`;
const children: { child: ChildProcess; done: Promise<unknown> }[] = [];

function start(name: string, cmd: string, args: string[], env = process.env, cdp = false) {
  const child = spawn(cmd, args, { env, stdio: cdp
    ? ['ignore', 'pipe', 'pipe', 'pipe', 'pipe']
    : ['ignore', 'pipe', 'pipe'] });
  const log = createWriteStream(`${name}.log`);
  child.stdout!.pipe(log, { end: false });
  child.stderr!.pipe(log, { end: false });
  const done = new Promise(resolve => {
    child.on('error', error => { log.write(`${error}\n`); });
    child.once('close', (code, signal) => log.end(() => resolve({ code, signal })));
  });
  children.push({ child, done });
  return child;
}

async function until<T>(name: string, read: () => Promise<T>, accept: (value: T) => boolean) {
  const deadline = Date.now() + 10_000;
  do {
    const value = await read();
    if (accept(value)) return value;
    await delay(50);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${name}`);
}

// The browser's DevTools transport is a private pipe, not another listener.
function connectCDP(browser: ChildProcess) {
  const tx = browser.stdio[3];
  const rx = browser.stdio[4];
  assert(tx instanceof Writable && rx instanceof Readable);
  // Closed early: the pending command rejects on write or times out below.
  tx.on('error', () => {});
  let next = 0;
  const pending = new Map<number, (message: any) => void>();
  let buffer = '';
  rx.setEncoding('utf8');
  rx.on('data', (chunk: string) => {
    const frames = (buffer + chunk).split('\0');
    buffer = frames.pop()!;
    for (const frame of frames) {
      const message = JSON.parse(frame);
      pending.get(message.id)?.(message);
    }
  });
  return (method: string, params: object = {}, sessionId?: string, timeoutMs = 5_000): Promise<any> => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`No CDP response to ${method}`));
    }, timeoutMs);
    pending.set(id, message => {
      pending.delete(id);
      clearTimeout(timer);
      if (message.error) reject(new Error(`${method}: ${message.error.message}`));
      else resolve(message.result);
    });
    tx.write(JSON.stringify({ id, method, params, sessionId }) + '\0', error => {
      if (error) { clearTimeout(timer); pending.delete(id); reject(error); }
    });
  });
}

let send: ReturnType<typeof connectCDP> | undefined;
try {
  const relay = start('relay', launcher, ['--port', '0', '--display', display]);
  let relayStderr = '';
  relay.stderr!.on('data', chunk => { relayStderr += chunk; });
  const port = await until('loopback HTTP bind', async () => {
    assert.equal(relay.exitCode, null);
    return /listening on http:\/\/127\.0\.0\.1:(\d+)/.exec(relayStderr)?.[1];
  }, Boolean);
  await access(socket);
  const url = `http://127.0.0.1:${port}`;
  const wasm = await fetch(`${url}/wland.wasm`, { signal: AbortSignal.timeout(5_000) });
  assert.equal(wasm.status, 200);
  assert.equal(wasm.headers.get('content-type'), 'application/wasm');
  assert.deepEqual(Buffer.from(await wasm.arrayBuffer()).subarray(0, 4), Buffer.from([0, 97, 115, 109]));

  // No real desktop, D-Bus, data or device mounts exist in the launcher namespace.
  const browser = start('chromium', chromium, [
    '--headless', '--no-sandbox', '--ozone-platform=headless', '--disable-gpu',
    '--disable-dev-shm-usage', '--disable-background-networking', '--disable-extensions',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-pipe',
    '--window-size=800,600', `--user-data-dir=${process.env.HOME}/chromium`, 'about:blank',
  ], process.env, true);
  send = connectCDP(browser);
  // Cold Chromium startup can take longer than an established CDP command.
  console.log(await send('Browser.getVersion', {}, undefined, 15_000));
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const navigation = await send('Page.navigate', { url }, sessionId);
  assert.equal(navigation.errorText, undefined);
  async function evaluate(expression: string) {
    const { result, exceptionDetails } = await send!('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
    assert.equal(exceptionDetails, undefined);
    return result.value;
  }
  await until('browser compositor WebSocket open', () => evaluate(`document.querySelector('#status')?.dataset.state`), value => value === 'open');

  const app = start('fixture', '/fixture', ['shm'], { ...process.env, WAYLAND_DISPLAY: display });
  async function frame() {
    assert.equal(app.exitCode, null);
    return evaluate(`(() => {
      const c = document.querySelector('#desktop canvas[data-wland]');
      if (!c) return null;
      const rgba = Array.from(c.getContext('2d').getImageData(125, 125, 1, 1).data);
      return { status: document.querySelector('#status').dataset.state,
        title: document.querySelector('#windows button')?.title, width: c.width, height: c.height, rgba };
    })()`);
  }
  function painted(value: any) {
    if (!value || value.status !== 'open' || value.title !== 'simple-shm' || value.width !== 250 || value.height !== 250) return false;
    const [r, g, b, a] = value.rgba;
    return a === 255 && g === ((r * 3) & 255) && b === 255 - r;
  }
  const first = await until('fixture title and paint', frame, painted);
  const next = await until('second fixture frame', frame, value => painted(value) && value.rgba[0] !== first.rgba[0]);
  const screenshot = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
  await writeFile('simple-shm.png', Buffer.from(screenshot.data, 'base64'));
  console.log(JSON.stringify({ url, socket, wasm: 'application/wasm', first, next }, null, 2));
} finally {
  if (send) await send('Browser.close').catch(() => {});
  for (const { child, done } of children.reverse()) {
    child.kill('SIGTERM');
    const abort = new AbortController();
    try {
      await Promise.race([done, delay(2_000, undefined, { signal: abort.signal }).then(() => child.kill('SIGKILL'))]);
      await done;
    } finally {
      abort.abort();
    }
  }
}
await assert.rejects(access(socket), { code: 'ENOENT' });
console.log('PASS: installed HTTP + Wasm + WebSocket + animated Wayland shm pixels; children reaped and socket removed');
