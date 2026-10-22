import { spawn } from "node:child_process";
import { rm, stat, readFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regression: full kanata-blueturn.srv.pb renders (default + optional
 * layer-status drop-in) must materialize to the filesystem with a CONCRETE
 * generated install-dropin.sh — no lazy `{{ _dropin_rows }}` template, no
 * literal `\n` separators between rows. Guards two framework behaviors in
 * tasks/compfuzor/vars_systemd_unit.tasks:
 *
 *  1. the drop-in installer BINS entry must be eagerly materialized via the
 *     template_value lookup at its own task scope — otherwise the lazy
 *     `{{ lookup('template', ...) }}` string stored in BINS renders later at
 *     scopes lacking _dropin_rows (gen_status merge_subsys blew up with
 *     "_dropin_rows undefined");
 *  2. the row join's '\n' escape must run in a FLOW template string — escape
 *     sequences inside block-scalar (>-) sources render literally on
 *     ansible-core >= 2.19, which produced one malformed
 *     `"...sudo"\n  "50-layer-status|..."` array element.
 *
 * These renders are materialization-only: every side-effecting phase is
 * bypassed and SRVS_DIR/ETCS_DIR point into gitignored scratch. The
 * generated installer is syntax-checked with `bash -n` (parse-only); nothing
 * executes it, and no systemctl/installer effects occur. The canonical
 * effective-namespace shape stays with the parent's
 * tests/integration/kanata_source_services.test.py suite.
 */

const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), "..", "..", "..");
const SCRATCH = join(PROJECT_ROOT, ".test-agent", "kanata-dropins");
const PLAYBOOK = "kanata-blueturn.srv.pb";

const BASE_BYPASSES: string[] = [
  "-e",
  "PKGS_BYPASS=True",
  "-e",
  "APT_BYPASS=True",
  "-e",
  "SYSTEMD_THUNK_BYPASS=True",
  "-e",
  "BINS_RUN_BYPASS=True",
  "-e",
  "GLOBAL_BINS_BYPASS=True",
];

interface RenderResult {
  code: number;
  output: string;
  srvRoot: string;
  etcRoot: string;
}

async function run(
  command: string,
  args: readonly string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<{ code: number; output: string }> {
  return await new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      cwd: options.cwd,
      env: options.env,
    });
    let output = "";
    child.stdout?.on("data", (chunk: Buffer): void => {
      output += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk: Buffer): void => {
      output += chunk.toString("utf8");
    });
    child.on("error", rejectRun);
    child.on("close", (code): void => {
      resolveRun({ code: code ?? -1, output });
    });
  });
}

/** Full ansible render of kanata-blueturn.srv.pb into an isolated run dir. */
async function renderPlaybook(variant: "default" | "status"): Promise<RenderResult> {
  const runRoot = join(SCRATCH, variant === "default" ? "run-default" : "run-status");
  await rm(runRoot, { recursive: true, force: true });
  await mkdir(SCRATCH, { recursive: true });
  const srvRoot = join(runRoot, "srv");
  const etcRoot = join(runRoot, "etc_opt");
  const extra: string[] = variant === "status" ? ["-e", "KANATA_BLUETURN_STATUS_ENABLED=True"] : [];
  const result = await run(
    "ansible-playbook",
    [
      "-i",
      "localhost,",
      "-c",
      "local",
      PLAYBOOK,
      "-e",
      `SRVS_DIR=${srvRoot}`,
      "-e",
      `ETCS_DIR=${etcRoot}`,
      ...BASE_BYPASSES,
      ...extra,
    ],
    {
      cwd: PROJECT_ROOT,
      env: { ...process.env, ANSIBLE_CONFIG: join(PROJECT_ROOT, "ansible.cfg") },
    },
  );
  return { ...result, srvRoot, etcRoot };
}

function expectConcreteInstaller(text: string, expectedRows: readonly string[]): void {
  expect(text, "generated installer must not carry template markers").not.toContain("{{");
  expect(text).not.toContain("_dropin_rows");
  expect(text).not.toContain("undefined");
  expect(
    text,
    "rows must be separated by real newlines, never a literal backslash-n",
  ).not.toContain("\\n");
  expect(text).toContain("DROPINS=(");
  for (const row of expectedRows) {
    // Each row is its own quoted array element on its own line.
    const escaped = row.replace(/[|.*+?^${}()[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^  "${escaped}"$`, "m");
    expect(text, `installer must contain row on its own line: ${row}`).toMatch(pattern);
  }
}

async function readIfExists(path: string): Promise<string | null> {
  const info = await stat(path).catch((): null => null);
  if (info === null || !info.isFile()) return null;
  return await readFile(path, "utf8");
}

describe("kanata-blueturn drop-in materialization (full ansible render)", () => {
  it("default render: installer materializes with the concrete namespace drop-in row", async () => {
    const render = await renderPlaybook("default");
    expect(render.code, `ansible render failed:\n${render.output.slice(-3000)}`).toBe(0);

    const installerPath = join(render.srvRoot, "kanata-blueturn", "bin", "install-dropin.sh");
    const installer = await readIfExists(installerPath);
    expect(installer, `generated installer must reach the FS at ${installerPath}`).not.toBeNull();
    if (installer === null) return;

    const syntax = await run("bash", ["-n", installerPath]);
    expect(syntax.code, `bash -n rejected the generated installer:\n${syntax.output}`).toBe(0);

    expectConcreteInstaller(installer, [
      "10-private-network|kanata-blueturn.service|/etc/systemd/system|systemctl|sudo",
    ]);
    // Default (status disabled): exactly one drop-in row, no status row.
    expect(installer).not.toContain("50-layer-status");

    const namespaceConf = await readIfExists(
      join(
        render.etcRoot,
        "kanata-blueturn",
        "kanata-blueturn.service.d",
        "10-private-network.conf",
      ),
    );
    expect(namespaceConf, "namespace drop-in conf must materialize").not.toBeNull();
    expect(namespaceConf).toContain("PrivateNetwork=True");

    const statusConf = await readIfExists(
      join(render.etcRoot, "kanata-blueturn", "kanata-blueturn.service.d", "50-layer-status.conf"),
    );
    expect(statusConf, "status drop-in must stay opt-in").toBeNull();
  }, 300_000);

  it("optional status render: two concrete rows as separate lines, port drop-in on FS", async () => {
    const render = await renderPlaybook("status");
    expect(render.code, `ansible render failed:\n${render.output.slice(-3000)}`).toBe(0);

    const installerPath = join(render.srvRoot, "kanata-blueturn", "bin", "install-dropin.sh");
    const installer = await readIfExists(installerPath);
    expect(installer, `generated installer must reach the FS at ${installerPath}`).not.toBeNull();
    if (installer === null) return;

    const syntax = await run("bash", ["-n", installerPath]);
    expect(syntax.code, `bash -n rejected the generated installer:\n${syntax.output}`).toBe(0);

    // Ordering plus per-line shape: this is the exact spot where the
    // block-scalar '\n' literalness bug produced one malformed element.
    expectConcreteInstaller(installer, [
      "10-private-network|kanata-blueturn.service|/etc/systemd/system|systemctl|sudo",
      "50-layer-status|kanata-blueturn.service|/etc/systemd/system|systemctl|sudo",
    ]);

    const statusConf = await readIfExists(
      join(render.etcRoot, "kanata-blueturn", "kanata-blueturn.service.d", "50-layer-status.conf"),
    );
    expect(statusConf, "opt-in status drop-in conf must materialize").not.toBeNull();
    if (statusConf !== null) {
      expect(statusConf).toContain("--port 127.0.0.1:16666");
      expect(statusConf).toContain("RestrictAddressFamilies=AF_UNIX AF_INET");
    }
  }, 300_000);

  it("cleans its own run directories, leaving the scratch README", async () => {
    for (const variant of ["run-default", "run-status"] as const) {
      await rm(join(SCRATCH, variant), { recursive: true, force: true });
    }
    const readme = await readIfExists(join(SCRATCH, "README.md"));
    expect(readme).not.toBeNull();
  }, 30_000);
});
