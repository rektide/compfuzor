#!/usr/bin/env node
/**
 * kanata/tools/simulate.ts — run kanata_simulated_input over a JSON case file
 * and compare the exact `out:↓Key`/`out:↑Key` event stream each case expects.
 *
 * Usage (see `--help` for the full text):
 *
 *   node kanata/tools/simulate.ts \
 *     --config kanata/fixtures/blueturn-layers.kbd \
 *     --cases   kanata/fixtures/blueturn-layers.cases.json \
 *     [--simulator /usr/local/src/kanata-git/repo/target/debug/kanata_simulated_input]
 *
 * For every case the tool writes the case's `input` to a temporary file under
 * `<project>/.test-agent/kanata-tools/` and invokes the simulator as
 * `simulator -c CONFIG -s TEMPFILE`. It NEVER passes `-o`/`--out` — that flag
 * makes the simulator OVERWRITE the input file. It never runs ordinary
 * `kanata` (a simulator path whose basename is exactly `kanata` is refused);
 * config validation by humans is `kanata --check`, outside this tool.
 *
 * Importable API:
 *
 *   import { runSimulations, loadCases, parseSimulatorOutput } from "./tools/simulate.ts";
 */

import { spawn } from "node:child_process";
import { access, constants, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/**
 * The simulator this host already carries (a debug build of the kanata fork at
 * /usr/local/src/kanata-git). Only a default for convenience — pass
 * --simulator to pin a different one.
 */
export const DEFAULT_SIMULATOR: string =
  "/usr/local/src/kanata-git/repo/target/debug/kanata_simulated_input";

export const DEFAULT_TIMEOUT_MS: number = 30_000;
export const MIN_TIMEOUT_MS: number = 500;
export const MAX_TIMEOUT_MS: number = 120_000;
/** Per-case cap on captured simulator stdout+stderr. */
export const MAX_CAPTURE_BYTES: number = 10_485_760;
/** Grace period after SIGTERM before SIGKILL on deadline overrun. */
const KILL_GRACE_MS: number = 1_500;

export type SimCase = {
  /** Human label used in reports and temp-file slugs. */
  name: string;
  /** Raw simulation-file content (e.g. `d:pgup t:35 u:pgup t:200`). */
  input: string;
  /** Exact expected event tokens, e.g. ["↓PgUp","↑PgUp"]. */
  expectedEvents: string[];
};

export type CaseStatus = "pass" | "fail" | "error";

export type CaseOutcome = {
  name: string;
  status: CaseStatus;
  /** Set for pass/fail comparisons. */
  expectedEvents?: string[];
  /** Set for pass/fail comparisons. */
  actualEvents?: string[];
  /** Simulator process exit code (null when killed by signal). */
  simulatorExitCode?: number | null;
  /** True when the per-case deadline killed the simulator. */
  timedOut?: boolean;
  /** Human explanation for fail/error outcomes. */
  message?: string;
};

export type SimulateReport = {
  simulator: string;
  config: string;
  scratchRoot: string;
  keptTemp: boolean;
  outcomes: CaseOutcome[];
  passed: number;
  failed: number;
  errored: number;
  allPassed: boolean;
};

export type SimulateOptions = {
  /** Path to the kanata .kbd config (must exist). */
  config: string;
  /** Cases to run (validate foreign JSON with loadCases first). */
  cases: readonly SimCase[];
  /** Simulator executable. Refused if basename is exactly `kanata`. */
  simulator: string;
  /** Per-case deadline in ms (default 30000, clamped 500..120000). */
  timeoutMs?: number;
  /** Scratch root (default `<projectRoot>/.test-agent/kanata-tools`). */
  scratchRoot?: string;
  /** Keep the per-run temp directory for debugging (default false). */
  keepTemp?: boolean;
};

/**
 * Extract the simulator's event tokens: every line of the combined
 * stdout+stderr text that starts with `out:` contributes the remainder of the
 * line. That is kanata's textual output-event stream — key presses/releases
 * (`out:↓PgUp`, `out:↑H`) rendered by the simulated KbdOut. Noise this filter
 * skips: the `42` debug lines, `t:100ms` tick markers, `outU:` unicode,
 * `out🖰:` mouse, `out-code:`/`out-raw:` variants, `scroll:` lines, log lines,
 * and the stderr summary table.
 */
export function parseSimulatorOutput(text: string): string[] {
  const events: string[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.endsWith("\r") ? line.slice(0, -1) : line;
    const match = /^out:(.*)$/.exec(trimmed);
    if (match !== null) {
      const token = match[1] ?? "";
      events.push(token);
    }
  }
  return events;
}

/**
 * Parse and validate a cases JSON document: an array of
 * `{ name: string, input: string, expectedEvents: string[] }`.
 * Throws Error with a precise message on any contract violation.
 */
export function loadCases(text: string): SimCase[] {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `cases file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!Array.isArray(document)) {
    throw new Error("cases file must be a JSON array of case objects");
  }
  const cases: SimCase[] = [];
  document.forEach((item: unknown, index: number): void => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new Error(`cases[${index}]: expected an object, got ${JSON.stringify(item)}`);
    }
    const record = item as Record<string, unknown>;
    const name = record["name"];
    if (typeof name !== "string" || name.length === 0) {
      throw new Error(`cases[${index}]: "name" must be a non-empty string`);
    }
    const input = record["input"];
    if (typeof input !== "string") {
      throw new Error(`cases[${index}] (${name}): "input" must be a string`);
    }
    const expected = record["expectedEvents"];
    if (!Array.isArray(expected)) {
      throw new Error(`cases[${index}] (${name}): "expectedEvents" must be an array of strings`);
    }
    expected.forEach((token: unknown, tokenIndex: number): void => {
      if (typeof token !== "string") {
        throw new Error(
          `cases[${index}] (${name}): expectedEvents[${tokenIndex}] must be a string`,
        );
      }
    });
    cases.push({ name, input, expectedEvents: expected as string[] });
  });
  if (cases.length === 0) {
    throw new Error("cases file contains no cases");
  }
  return cases;
}

async function findProjectRoot(): Promise<string> {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    try {
      await stat(join(dir, "package.json"));
      return dir;
    } catch {
      const parent = dirname(dir);
      if (parent === dir) return process.cwd();
      dir = parent;
    }
  }
}

const SCRATCH_README: string = `# kanata-tools scratch

Transient simulation inputs written by kanata/tools/simulate.ts. Each run
creates run-*/case-NNN-*.txt temp files here and removes its own directory
when finished (--keep-temp retains one for debugging). Gitignored; nothing
load-bearing lives here. The simulator is invoked with -s <file> and never
with -o (which would overwrite the input file).
`;

async function prepareScratch(root: string): Promise<void> {
  await mkdir(root, { recursive: true });
  try {
    await writeFile(join(root, "README.md"), SCRATCH_README, { flag: "wx" });
  } catch {
    // Existing README is fine; never overwrite whatever else is there.
  }
}

function slugFor(name: string): string {
  const slug = name.replaceAll(/[^A-Za-z0-9._-]+/g, "-").replaceAll(/^-+|-+$/g, "");
  return slug.length > 0 ? slug.slice(0, 40) : "case";
}

function describeDivergence(expected: readonly string[], actual: readonly string[]): string {
  const shared = Math.min(expected.length, actual.length);
  for (let i = 0; i < shared; i++) {
    if (expected[i] !== actual[i]) {
      return `first divergence at event ${i}: expected ${JSON.stringify(expected[i])}, got ${JSON.stringify(actual[i])}`;
    }
  }
  if (expected.length !== actual.length) {
    return `identical for ${shared} event(s), then expected ${expected.length} total but got ${actual.length}`;
  }
  return "event arrays match";
}

async function runCase(
  simulator: string,
  configAbs: string,
  simCase: SimCase,
  caseFile: string,
  timeoutMs: number,
): Promise<CaseOutcome> {
  await writeFile(caseFile, simCase.input.endsWith("\n") ? simCase.input : `${simCase.input}\n`);
  return await new Promise<CaseOutcome>((resolveCase, rejectCase) => {
    const child = spawn(simulator, ["-c", configAbs, "-s", caseFile], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let captured = 0;
    let truncated = false;
    let timedOut = false;
    let killTimer: NodeJS.Timeout | undefined;
    const deadline = setTimeout((): void => {
      timedOut = true;
      child.kill("SIGTERM");
      killTimer = setTimeout((): void => {
        child.kill("SIGKILL");
      }, KILL_GRACE_MS);
    }, timeoutMs);

    const capture = (channel: "stdout" | "stderr", chunk: Buffer): void => {
      captured += chunk.length;
      if (captured > MAX_CAPTURE_BYTES) {
        truncated = true;
        child.kill("SIGTERM");
        return;
      }
      if (channel === "stdout") stdout += chunk.toString("utf8");
      else stderr += chunk.toString("utf8");
    };
    child.stdout?.on("data", (chunk: Buffer): void => capture("stdout", chunk));
    child.stderr?.on("data", (chunk: Buffer): void => capture("stderr", chunk));

    child.on("error", (error: Error): void => {
      clearTimeout(deadline);
      if (killTimer !== undefined) clearTimeout(killTimer);
      rejectCase(new Error(`could not run simulator: ${error.message}`));
    });

    child.on("close", (code: number | null): void => {
      clearTimeout(deadline);
      if (killTimer !== undefined) clearTimeout(killTimer);
      const name = simCase.name;
      if (truncated) {
        resolveCase({
          name,
          status: "error",
          simulatorExitCode: code,
          message: `simulator output exceeded the ${MAX_CAPTURE_BYTES} byte capture budget`,
        });
        return;
      }
      if (timedOut) {
        resolveCase({
          name,
          status: "error",
          simulatorExitCode: code,
          timedOut: true,
          message: `simulator exceeded the ${timeoutMs} ms deadline and was killed`,
        });
        return;
      }
      if (code !== 0) {
        const tail = stderr.trim().split("\n").slice(-3).join(" | ");
        resolveCase({
          name,
          status: "error",
          simulatorExitCode: code,
          message: `simulator exited ${code}${tail.length > 0 ? `: ${tail}` : ""}`,
        });
        return;
      }
      // The event block lands on stdout after processing; the stderr summary
      // table carries no `out:` lines, so plain concatenation is order-safe.
      const actualEvents = parseSimulatorOutput(stdout + stderr);
      const passes =
        actualEvents.length === simCase.expectedEvents.length &&
        actualEvents.every((token, i): boolean => token === simCase.expectedEvents[i]);
      resolveCase(
        passes
          ? {
              name,
              status: "pass",
              expectedEvents: simCase.expectedEvents,
              actualEvents,
              simulatorExitCode: code,
            }
          : {
              name,
              status: "fail",
              expectedEvents: simCase.expectedEvents,
              actualEvents,
              simulatorExitCode: code,
              message: describeDivergence(simCase.expectedEvents, actualEvents),
            },
      );
    });
  });
}

/**
 * Run every case against the simulator, one fresh invocation per case (the
 * simulator builds a fresh Kanata state machine per -s file, so cases stay
 * independent). Throws Error for setup problems (missing config, unusable
 * simulator, plain-kanata guard); per-case simulator failures are reported as
 * errored outcomes instead.
 */
export async function runSimulations(options: SimulateOptions): Promise<SimulateReport> {
  const configAbs = resolve(options.config);
  const configStat = await stat(configAbs).catch((): null => null);
  if (configStat === null || !configStat.isFile()) {
    throw new Error(`config file not found: ${options.config}`);
  }
  if (basename(options.simulator) === "kanata") {
    throw new Error(
      `refusing to run ordinary kanata (${options.simulator}); pass a kanata_simulated_input build`,
    );
  }
  await access(options.simulator, constants.X_OK).catch(() => {
    throw new Error(`simulator is not executable: ${options.simulator}`);
  });

  const timeoutMs = Math.min(
    MAX_TIMEOUT_MS,
    Math.max(MIN_TIMEOUT_MS, options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  );
  const scratchRoot = resolve(
    options.scratchRoot ?? join(await findProjectRoot(), ".test-agent", "kanata-tools"),
  );
  await prepareScratch(scratchRoot);
  const runDir = await mkdtemp(join(scratchRoot, "run-"));

  const outcomes: CaseOutcome[] = [];
  try {
    let index = 0;
    for (const simCase of options.cases) {
      index += 1;
      const caseFile = join(
        runDir,
        `case-${String(index).padStart(3, "0")}-${slugFor(simCase.name)}.txt`,
      );
      outcomes.push(await runCase(options.simulator, configAbs, simCase, caseFile, timeoutMs));
    }
  } finally {
    if (options.keepTemp !== true) {
      await rm(runDir, { recursive: true, force: true });
    }
  }

  const passed = outcomes.filter((o): boolean => o.status === "pass").length;
  const failed = outcomes.filter((o): boolean => o.status === "fail").length;
  const errored = outcomes.filter((o): boolean => o.status === "error").length;
  return {
    simulator: options.simulator,
    config: configAbs,
    scratchRoot,
    keptTemp: options.keepTemp === true,
    outcomes,
    passed,
    failed,
    errored,
    allPassed: failed === 0 && errored === 0,
  };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export type SimulateCliOptions = {
  config: string;
  cases: string;
  simulator: string;
  timeoutMs: number;
  scratchRoot: string | null;
  keepTemp: boolean;
  json: boolean;
};

export type ParseOk<T> = { ok: true; value: T };
export type ParseFailure = { ok: false; error: string };
export type ParseResult<T> = ParseOk<T> | ParseFailure;

export const SIMULATE_HELP: string = `kanata simulate — run kanata_simulated_input over a JSON case file

Usage:
  simulate.ts --config CONFIG.kbd --cases CASES.json [--simulator EXE]
              [--timeout-ms N] [--scratch-root DIR] [--keep-temp] [--json]

Options:
  -c, --config PATH         kanata .kbd config (REQUIRED)
      --cases PATH          case file (REQUIRED), JSON array of
                            { "name": string, "input": string,
                              "expectedEvents": string[] }
  -s, --simulator PATH      simulator executable
                            (default: ${DEFAULT_SIMULATOR})
  -t, --timeout-ms N        per-case deadline (default ${DEFAULT_TIMEOUT_MS},
                            clamped ${MIN_TIMEOUT_MS}..${MAX_TIMEOUT_MS})
      --scratch-root DIR    temp root (default <project>/.test-agent/kanata-tools)
      --keep-temp           keep this run's temp directory for debugging
      --json                machine-readable report on stdout
  -h, --help                this text

How cases run:
  each case's "input" is written verbatim to a temp file and the simulator is
  invoked as: SIMULATOR -c CONFIG -s TEMPFILE — one fresh invocation per case
  (the simulator builds fresh state per -s file, so cases are independent).
  The -o/--out flag is NEVER passed: it makes the simulator overwrite its
  input file. A simulator path whose basename is exactly "kanata" is refused;
  this tool runs the pure simulator only, never the live remapper.

Output contract:
  events are the simulator's textual \`out:↓Key\` / \`out:↑Key\` lines (key names
  like PgUp, PgDown, H, LAlt…), collected from combined stdout+stderr in order
  and compared EXACTLY against expectedEvents (tokens without the "out:"
  prefix). Filtered out: the simulator's stray "42" debug lines, "t:Nms" tick
  markers, outU:/out🖰:/out-code:/out-raw:/scroll: lines, logs, and the stderr
  summary table. Simulation needs explicit \`t:\` ticks (e.g. t:200) to let
  kanata's state machine flush deferred output — include them in "input".

Exit codes:
  0  every case passed
  1  usage/contract error (nothing ran)
  2  at least one case failed (event mismatch)
  3  at least one case errored (simulator crash/timeout)`;

export function parseSimulateArgs(
  argv: readonly string[],
): ParseResult<SimulateCliOptions & { help: boolean }> {
  const value: SimulateCliOptions & { help: boolean } = {
    config: "",
    cases: "",
    simulator: DEFAULT_SIMULATOR,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    scratchRoot: null,
    keepTemp: false,
    json: false,
    help: false,
  };
  const need = (flag: string, i: number): string => {
    const next = argv[i + 1];
    if (next === undefined) throw new Error(`${flag} requires a value`);
    return next;
  };
  try {
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (arg === "-h" || arg === "--help") {
        value.help = true;
      } else if (arg === "-c" || arg === "--config") {
        value.config = need(arg, i++);
      } else if (arg === "--cases") {
        value.cases = need(arg, i++);
      } else if (arg === "-s" || arg === "--simulator") {
        value.simulator = need(arg, i++);
      } else if (arg === "-t" || arg === "--timeout-ms") {
        const text = need(arg, i++);
        if (!/^\d+$/.test(text)) throw new Error(`--timeout-ms expects an integer, got: ${text}`);
        value.timeoutMs = Number.parseInt(text, 10);
      } else if (arg === "--scratch-root") {
        value.scratchRoot = need(arg, i++);
      } else if (arg === "--keep-temp") {
        value.keepTemp = true;
      } else if (arg === "--json") {
        value.json = true;
      } else {
        throw new Error(`unknown argument: ${arg}`);
      }
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  if (!value.help) {
    if (value.config === "") return { ok: false, error: "--config is required" };
    if (value.cases === "") return { ok: false, error: "--cases is required" };
  }
  return { ok: true, value };
}

/** Run the simulate CLI against `argv`. Returns the exit code; never throws. */
export async function runSimulateCli(argv: readonly string[]): Promise<number> {
  let parsed: ParseResult<SimulateCliOptions & { help: boolean }>;
  try {
    parsed = parseSimulateArgs(argv);
  } catch (error) {
    process.stderr.write(
      `error: ${error instanceof Error ? error.message : String(error)}\n\n${SIMULATE_HELP}\n`,
    );
    return 1;
  }
  if (!parsed.ok) {
    process.stderr.write(`error: ${parsed.error}\n\n${SIMULATE_HELP}\n`);
    return 1;
  }
  if (parsed.value.help) {
    process.stdout.write(`${SIMULATE_HELP}\n`);
    return 0;
  }
  const opts = parsed.value;

  let cases: SimCase[];
  try {
    cases = loadCases(await readFile(opts.cases, "utf8"));
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  let report: SimulateReport;
  try {
    report = await runSimulations({
      config: opts.config,
      cases,
      simulator: opts.simulator,
      timeoutMs: opts.timeoutMs,
      scratchRoot: opts.scratchRoot ?? undefined,
      keepTemp: opts.keepTemp,
    });
  } catch (error) {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    let index = 0;
    for (const outcome of report.outcomes) {
      index += 1;
      const label = `case ${index}/${report.outcomes.length}: ${outcome.name}`;
      if (outcome.status === "pass") {
        process.stdout.write(`PASS ${label}\n`);
      } else if (outcome.status === "fail") {
        process.stdout.write(`FAIL ${label}\n`);
        if (outcome.message !== undefined) process.stdout.write(`  ${outcome.message}\n`);
        process.stdout.write(
          `  expected (${outcome.expectedEvents?.length ?? 0}): ${JSON.stringify(outcome.expectedEvents)}\n`,
        );
        process.stdout.write(
          `  actual   (${outcome.actualEvents?.length ?? 0}): ${JSON.stringify(outcome.actualEvents)}\n`,
        );
      } else {
        process.stdout.write(`ERROR ${label}\n`);
        if (outcome.message !== undefined) process.stdout.write(`  ${outcome.message}\n`);
      }
    }
    process.stdout.write(
      `---\n${report.passed}/${report.outcomes.length} passed, ${report.failed} failed, ${report.errored} errored\n`,
    );
    if (report.keptTemp) process.stdout.write(`temp kept at: ${report.scratchRoot}\n`);
  }

  if (report.allPassed) return 0;
  if (report.failed > 0) return 2;
  return 3;
}

// Direct-invocation detection (see status.ts for rationale).
function detectInvocation(argv1: string): Promise<boolean> {
  return realpath(argv1)
    .then((invoked) =>
      realpath(fileURLToPath(import.meta.url)).then((self): boolean => invoked === self),
    )
    .catch((): boolean => false);
}

if (process.argv[1] !== undefined) {
  void detectInvocation(process.argv[1])
    .then(async (isMain): Promise<void> => {
      if (!isMain) return;
      process.exitCode = await runSimulateCli(process.argv.slice(2));
    })
    .catch((error: unknown): void => {
      process.stderr.write(
        `unexpected failure: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    });
}
