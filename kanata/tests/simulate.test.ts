import { spawn } from "node:child_process";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_SIMULATOR,
  loadCases,
  parseSimulatorOutput,
  runSimulations,
  type SimCase,
} from "../tools/simulate.ts";

const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), "..", "..", "..");
const TOOL = new URL("../tools/simulate.ts", import.meta.url).pathname;
/** Tests keep their fakes under the project's gitignored scratch area. */
const TEST_SCRATCH = join(PROJECT_ROOT, ".test-agent", "kanata-tests");

/**
 * Deterministic fake simulator. Fails hard (exit 9) if it ever sees -o/--out,
 * records that it received a readable -s input file, and emits a fixed event
 * stream derived from the input content:
 *   input contains "MISMATCH" -> wrong events, input containing "FAILCASE"
 *   otherwise out:↓PgUp / out:↑PgUp surrounded by realistic noise.
 */
const FAKE_SIMULATOR = `#!/usr/bin/env node
const fs = require("node:fs");
const argv = process.argv.slice(2);
if (argv.includes("-o") || argv.includes("--out")) {
  console.error("fake simulator: -o/--out must never be passed");
  process.exit(9);
}
const flag = argv.indexOf("-s");
if (flag === -1 || argv[flag + 1] === undefined) {
  console.error("fake simulator: missing -s <file>");
  process.exit(8);
}
const input = fs.readFileSync(argv[flag + 1], "utf8");
if (input.includes("SLEEP")) {
  setTimeout(() => process.stdout.write("late\\n"), 60_000);
  process.stderr.write("19:00:00.0000 [INFO] fake sleeping\\n");
} else {
  process.stdout.write("42\\n42\\n");
  if (input.includes("MISMATCH")) {
    process.stdout.write("out:↓LAlt\\nout:↑LAlt\\n");
  } else {
    process.stdout.write("out:↓PgUp\\nout:↑PgUp\\n");
  }
  process.stderr.write("19:00:00.0000 [INFO] fake done\\n");
}
`;

async function writeFakeSimulator(root: string): Promise<string> {
  await mkdir(root, { recursive: true });
  const path = join(root, "fake-kanata-sim.cjs");
  await writeFile(path, FAKE_SIMULATOR);
  await chmod(path, 0o755);
  return path;
}

async function writeConfig(root: string): Promise<string> {
  const path = join(root, "fake.kbd");
  await writeFile(path, "(defcfg)\n(defsrc a)\n(deflayer base b)\n");
  return path;
}

async function makeFixtureSpace(
  label: string,
): Promise<{ dir: string; fake: string; config: string }> {
  await mkdir(TEST_SCRATCH, { recursive: true });
  const dir = await mkdtemp(join(TEST_SCRATCH, `${label}-`));
  const fake = await writeFakeSimulator(dir);
  const config = await writeConfig(dir);
  return { dir, fake, config };
}

async function cleanup(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true });
}

describe("parseSimulatorOutput", () => {
  it("extracts out: event tokens and ignores known noise", () => {
    const text = [
      "42",
      "19:22:32.7925 [INFO] kanata_simulated_input v0.1.0 starting",
      "out:↓PgUp",
      "t:100ms",
      "out:↑PgUp",
      "outU:é",
      "out🖰:↓Left",
      "out-code:45;Press",
      "out-raw:InputEvent { code: 45, up: false }",
      "scroll:Up,3",
      "Σout │  ↓PgUp    ↑PgUp",
      "",
    ].join("\n");
    expect(parseSimulatorOutput(text)).toEqual(["↓PgUp", "↑PgUp"]);
  });

  it("returns an empty array for output without events", () => {
    expect(parseSimulatorOutput("42\n42\nall quiet\n")).toEqual([]);
  });
});

describe("loadCases", () => {
  it("parses a valid contract", () => {
    const cases = loadCases(
      JSON.stringify([
        { name: "tap", input: "d:pgup t:35 u:pgup t:200", expectedEvents: ["↓PgUp", "↑PgUp"] },
      ]),
    );
    expect(cases).toHaveLength(1);
    expect(cases[0]?.name).toBe("tap");
  });

  it("rejects malformed contracts precisely", () => {
    expect(() => loadCases("{")).toThrow(/not valid JSON/);
    expect(() => loadCases('{"name":"x"}')).toThrow(/JSON array/);
    expect(() => loadCases("[{}]")).toThrow(/cases\[0\].*name/);
    expect(() => loadCases(JSON.stringify([{ name: "", input: "", expectedEvents: [] }]))).toThrow(
      /cases\[0\].*name/,
    );
    expect(() => loadCases(JSON.stringify([{ name: "a", input: 1, expectedEvents: [] }]))).toThrow(
      /input/,
    );
    expect(() =>
      loadCases(JSON.stringify([{ name: "a", input: "", expectedEvents: "no" }])),
    ).toThrow(/expectedEvents.*array/);
    expect(() =>
      loadCases(JSON.stringify([{ name: "a", input: "", expectedEvents: ["ok", 3] }])),
    ).toThrow(/expectedEvents\[1\]/);
    expect(() => loadCases("[]")).toThrow(/no cases/);
  });
});

describe("runSimulations with a fake simulator", () => {
  it("passes exact-match cases and never passes -o", async () => {
    const space = await makeFixtureSpace("pass");
    try {
      const cases: SimCase[] = [
        {
          name: "clean tap",
          input: "d:pgup t:35 u:pgup t:200",
          expectedEvents: ["↓PgUp", "↑PgUp"],
        },
      ];
      const report = await runSimulations({
        config: space.config,
        cases,
        simulator: space.fake,
        timeoutMs: 5000,
        scratchRoot: join(space.dir, "scratch"),
      });
      expect(report.allPassed).toBe(true);
      expect(report.outcomes[0]?.status).toBe("pass");
      // The fake exits 9 if it ever sees -o; a pass proves it did not.
    } finally {
      await cleanup(space.dir);
    }
  }, 20_000);

  it("flags event mismatches with a divergence message", async () => {
    const space = await makeFixtureSpace("mismatch");
    try {
      const report = await runSimulations({
        config: space.config,
        cases: [
          {
            name: "wrong expectation",
            input: "MISMATCH d:pgdn t:35 u:pgdn t:200",
            expectedEvents: ["↓PgUp", "↑PgUp"],
          },
        ],
        simulator: space.fake,
        timeoutMs: 5000,
        scratchRoot: join(space.dir, "scratch"),
      });
      expect(report.allPassed).toBe(false);
      expect(report.failed).toBe(1);
      const outcome = report.outcomes[0];
      expect(outcome?.status).toBe("fail");
      expect(outcome?.message).toContain("first divergence");
      expect(outcome?.actualEvents).toEqual(["↓LAlt", "↑LAlt"]);
    } finally {
      await cleanup(space.dir);
    }
  }, 20_000);

  it("kills simulators that exceed the deadline", async () => {
    const space = await makeFixtureSpace("timeout");
    try {
      const report = await runSimulations({
        config: space.config,
        cases: [{ name: "sleeps forever", input: "SLEEP", expectedEvents: [] }],
        simulator: space.fake,
        timeoutMs: 700, // clamped up to MIN_TIMEOUT_MS (500); still << the 60s sleep
        scratchRoot: join(space.dir, "scratch"),
      });
      expect(report.errored).toBe(1);
      expect(report.outcomes[0]?.timedOut).toBe(true);
    } finally {
      await cleanup(space.dir);
    }
  }, 20_000);

  it("removes its own scratch run directory but keeps it with keepTemp", async () => {
    const space = await makeFixtureSpace("scratch");
    const scratchRoot = join(space.dir, "scratch");
    try {
      const pass: SimCase[] = [{ name: "a", input: "d:a", expectedEvents: ["↓PgUp", "↑PgUp"] }];
      await runSimulations({
        config: space.config,
        cases: pass,
        simulator: space.fake,
        timeoutMs: 5000,
        scratchRoot,
      });
      const entries = existsSync(scratchRoot) ? await readdir(scratchRoot) : [];
      expect(entries).toEqual(["README.md"]);
      expect(existsSync(join(scratchRoot, "README.md"))).toBe(true);

      const kept = await runSimulations({
        config: space.config,
        cases: pass,
        simulator: space.fake,
        timeoutMs: 5000,
        scratchRoot,
        keepTemp: true,
      });
      expect(kept.keptTemp).toBe(true);
      expect(kept.outcomes[0]?.status).toBe("pass");
    } finally {
      await cleanup(space.dir);
    }
  }, 20_000);

  it("refuses a simulator path named kanata and missing prerequisites", async () => {
    const space = await makeFixtureSpace("guards");
    const cases: SimCase[] = [{ name: "a", input: "", expectedEvents: [] }];
    try {
      await expect(
        runSimulations({
          config: space.config,
          cases,
          simulator: join(space.dir, "kanata"),
          timeoutMs: 1000,
          scratchRoot: join(space.dir, "scratch"),
        }),
      ).rejects.toThrow(/ordinary kanata/);
      await expect(
        runSimulations({
          config: join(space.dir, "missing.kbd"),
          cases,
          simulator: space.fake,
          timeoutMs: 1000,
          scratchRoot: join(space.dir, "scratch"),
        }),
      ).rejects.toThrow(/config file not found/);
      await expect(
        runSimulations({
          config: space.config,
          cases,
          simulator: join(space.dir, "no-such-executable"),
          timeoutMs: 1000,
          scratchRoot: join(space.dir, "scratch"),
        }),
      ).rejects.toThrow(/not executable/);
    } finally {
      await cleanup(space.dir);
    }
  }, 20_000);
});

describe("simulate CLI end to end", () => {
  function runTool(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [TOOL, ...args], { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
      child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf8")));
      child.on("error", reject);
      child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
    });
  }

  it("--help documents the contract and the -o prohibition", async () => {
    const result = await runTool(["--help"]);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("expectedEvents");
    expect(result.stdout).toContain("NEVER");
    expect(result.stdout).toContain("kanata_simulated_input");
  }, 10_000);

  it("exits 1 on missing required flags", async () => {
    const result = await runTool([]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("--config");
  }, 10_000);
});

/** Optional real-engine tests: both output-only and gesture-enabled entrypoints. */
describe.each(["blueturn-layers", "blueturn-outputs"])(
  "%s via the real simulator (optional)",
  (fixture) => {
    const fixturesRoot = resolve(PROJECT_ROOT, "kanata", "fixtures");
    const configPath = join(fixturesRoot, `${fixture}.kbd`);
    const casesPath = join(fixturesRoot, `${fixture}.cases.json`);

    it.skipIf(!existsSync(configPath) || !existsSync(casesPath) || !existsSync(DEFAULT_SIMULATOR))(
      "all fixture cases pass exactly",
      async () => {
        const cases = loadCases(await readFile(casesPath, "utf8"));
        const report = await runSimulations({
          config: configPath,
          cases,
          simulator: DEFAULT_SIMULATOR,
          timeoutMs: 30_000,
        });
        for (const outcome of report.outcomes) {
          if (outcome.status !== "pass") {
            console.error(JSON.stringify(outcome, null, 2));
          }
        }
        expect(report.allPassed).toBe(true);
        expect(report.outcomes).toHaveLength(cases.length);
      },
      120_000,
    );
  },
);
