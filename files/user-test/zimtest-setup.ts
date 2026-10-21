#!/usr/bin/env node
/**
 * zimtest-setup.ts — provision a fresh user-test band account with the
 * zim2 host + mise2 and verify their integration. Operator-side fixture
 * runner for user-test.etc.pb (beside the user-add/user-status/user-remove
 * factory bins); automates the hand sequence recorded in
 * doc/config/zimtest-native-stack.md:
 *
 *   create (user-test factory) -> stage a target-owned source subset ->
 *   render zim2/mise2 as the target in a clean environment -> generated
 *   installers (canonical registry donor first) -> disable unavailable-tool
 *   modules -> optional mise end-to-end tool proof -> zimtest_account.py
 *
 * Usage:
 *   zimtest-setup.ts --user zimtest3 [options]
 *   sudo -iu zimtest3                       # explore the result
 *
 * Options (CLI > ZIMTEST_* env > rendered playbook defaults):
 *   --user NAME              required account (user-test band)
 *   --source DIR             operator compfuzor checkout
 *   --stage-subdir PATH      target-relative stage path
 *   --playbooks A,B          playbooks to render as the target, in order
 *   --disable-modules A,B    unavailable-tool modules to disable (none)
 *   --mise-tool TOOL         mise tool installed globally as the proof (none)
 *   --opencode auto|on|off   account-probe OpenCode mode
 *   --probe-arg ARG          extra arg for zimtest_account.py (repeatable)
 *   --skip-probe             do not stage/run the account probe
 *   --no-create              account exists; skip the factory
 *   --no-stage               reuse the existing staged source
 *   --log-dir DIR            override the run log directory
 *
 * Every target command runs through sudo -u in an empty environment,
 * starting in the account HOME: inherited operator cwds made mise discover
 * the operator's ancestor .tool-versions in earlier rehearsals. The opencode
 * stack is not installed by default; extend --playbooks for it and see the
 * native-stack doc for its ports, credentials and install ordering.
 *
 * Exit: 0 provisioned (or probe skipped), 1 step failure, 2 usage error.
 */

import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

// Rendered from user-test.etc.pb vars at deploy time; ZIMTEST_* env and CLI
// flags override. Keep this the only Jinja-bearing block in the file.
const RENDERED_DEFAULTS = {
  source: "{{ zimtest_source }}",
  stageSubdir: "{{ zimtest_stage_subdir }}",
  playbooks: "{{ zimtest_playbooks }}",
  disableModules: "{{ zimtest_disable_modules }}",
  miseTool: "{{ zimtest_mise_tool }}",
};

const TARGET_PATH = "/usr/local/bin:/usr/bin:/bin";
const STAGE_ENTRIES = [
  "ansible.cfg", "examples-private", "files", "library", "roles",
  "runtime", "tasks", "vars",
];

interface Options {
  user: string;
  source: string;
  stageSubdir: string;
  playbooks: string[];
  disableModules: string[];
  miseTool: string;
  opencode: string;
  probeArgs: string[];
  skipProbe: boolean;
  noCreate: boolean;
  noStage: boolean;
  logDir: string | undefined;
}

interface UserEntry {
  uid: number;
  gid: number;
  home: string;
  group: string;
}

function envDefault(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

function expandHome(value: string): string {
  return value === "$HOME"
    ? homedir()
    : value.startsWith("$HOME/")
      ? join(homedir(), value.slice("$HOME/".length))
      : value;
}

function csv(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function quote(value: string): string {
  return /[^A-Za-z0-9_@%+=:,./-]/.test(value)
    ? `'` + value.replace(/'/g, `'\\''`) + `'`
    : value;
}

function fail(message: string): never {
  console.error(`zimtest-setup: ` + message);
  process.exit(2);
}

function parseCli(): Options {
  const { values } = parseArgs({
    options: {
      user: { type: "string" },
      source: { type: "string", default: envDefault("ZIMTEST_SOURCE", RENDERED_DEFAULTS.source) },
      "stage-subdir": { type: "string", default: envDefault("ZIMTEST_STAGE_SUBDIR", RENDERED_DEFAULTS.stageSubdir) },
      playbooks: { type: "string", default: envDefault("ZIMTEST_PLAYBOOKS", RENDERED_DEFAULTS.playbooks) },
      "disable-modules": { type: "string", default: envDefault("ZIMTEST_DISABLE_MODULES", RENDERED_DEFAULTS.disableModules) },
      "mise-tool": { type: "string", default: envDefault("ZIMTEST_MISE_TOOL", RENDERED_DEFAULTS.miseTool) },
      opencode: { type: "string", default: envDefault("ZIMTEST_OPENCODE", "auto") },
      "probe-arg": { type: "string", multiple: true, default: [] },
      "skip-probe": { type: "boolean", default: false },
      "no-create": { type: "boolean", default: false },
      "no-stage": { type: "boolean", default: false },
      "log-dir": { type: "string" },
    },
    strict: true,
  });
  if (values.user === undefined) fail("--user is required");
  if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(values.user)) fail("--user must be a safe account name");
  if (!["auto", "on", "off"].includes(values.opencode)) fail("--opencode must be auto, on or off");
  const lower = (value: string) => value.trim().toLowerCase();
  return {
    user: values.user,
    source: expandHome(values.source),
    stageSubdir: values["stage-subdir"],
    playbooks: csv(values.playbooks),
    disableModules: lower(values["disable-modules"]) === "none" ? [] : csv(values["disable-modules"]),
    miseTool: lower(values["mise-tool"]) === "none" ? "" : values["mise-tool"],
    opencode: values.opencode,
    probeArgs: values["probe-arg"],
    skipProbe: values["skip-probe"],
    noCreate: values["no-create"],
    noStage: values["no-stage"],
    logDir: values["log-dir"],
  };
}

class Fixture {
  readonly options: Options;
  entry: UserEntry | undefined;
  private logDir: string | undefined;

  constructor(options: Options) {
    this.options = options;
  }

  private banner(title: string): void {
    console.log(`\n=== ` + title);
  }

  private resolveLogDir(): string {
    if (this.options.logDir) return this.options.logDir;
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 15);
    return join(
      this.options.source, ".test-agent", "zimtest-integration",
      `setup-${this.options.user}-${stamp}`,
    );
  }

  private logPath(title: string): string {
    this.logDir ??= this.resolveLogDir();
    mkdirSync(this.logDir, { recursive: true });
    return join(this.logDir, title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".log");
  }

  /** Run a step, logging output to the run directory; print tail on failure. */
  run(title: string, argv: string[], extra?: { env?: Record<string, string>; cwd?: string }): void {
    const log = this.logPath(title);
    console.log(`-- ` + title + `: ` + argv.map(quote).join(" "));
    const result = spawnSync(argv[0], argv.slice(1), {
      cwd: extra?.cwd,
      env: extra?.env,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 128 * 1024 * 1024,
      encoding: "utf8",
    });
    if (result.stdout) appendFileSync(log, result.stdout);
    if (result.stderr) appendFileSync(log, result.stderr);
    if (result.error) {
      console.error(`!! ` + title + ` failed to start: ` + result.error.message);
      process.exit(1);
    }
    if (result.status !== 0) {
      const tail = (readFileSync(log, "utf8").split("\n").slice(-60)).join("\n");
      console.error(`!! ` + title + ` failed (exit ` + result.status + `); log: ` + log);
      console.error(tail);
      process.exit(1);
    }
  }

  /** argv running script as the target in an empty environment, HOME first. */
  userSh(script: string, env?: Record<string, string>): string[] {
    const entry = this.entry ?? fail("target account not resolved yet");
    const environment: Record<string, string> = {
      HOME: entry.home,
      USER: this.options.user,
      LOGNAME: this.options.user,
      PATH: TARGET_PATH,
      TERM: "xterm-256color",
      ...env,
    };
    return [
      "sudo", "-n", "-u", this.options.user, "-H", "env", "-i",
      ...Object.entries(environment).map(([key, value]) => key + `=` + value),
      "/bin/zsh", "-c", `cd $HOME && ` + script,
    ];
  }

  private lookupUser(name: string): UserEntry | undefined {
    const found = spawnSync("getent", ["passwd", name], { encoding: "utf8" });
    if (found.status !== 0 || !found.stdout.trim()) return undefined;
    const fields = found.stdout.trim().split(":");
    const gid = Number(fields[3]);
    const group = spawnSync("getent", ["group", String(gid)], { encoding: "utf8" });
    return {
      uid: Number(fields[2]),
      gid,
      home: fields[5],
      group: group.status === 0 ? group.stdout.trim().split(":")[0] : String(gid),
    };
  }

  create(): void {
    this.banner(`resolve account (user-test factory)`);
    const existing = this.lookupUser(this.options.user);
    if (existing && this.options.noCreate) {
      this.entry = existing;
      return;
    }
    if (existing && !this.options.noCreate) {
      this.entry = existing; // factory rerun is idempotent and refreshes grants
    }
    if (!this.options.noCreate) {
      this.run(
        `create user`,
        [
          "ansible-playbook", "-i", "localhost,", "-c", "local",
          join(this.options.source, "user-test.etc.pb"),
          "-e", `USER_TEST_USERS=` + this.options.user,
        ],
        { cwd: this.options.source },
      );
    }
    this.entry ??= this.lookupUser(this.options.user);
    if (!this.entry) fail(`account ` + this.options.user + ` does not exist after the factory run`);
  }

  stage(): void {
    const entry = this.entry ?? fail("target account not resolved yet");
    if (this.options.noStage) {
      console.log(`\n-- staging: skipped (--no-stage)`);
      return;
    }
    const stage = join(entry.home, this.options.stageSubdir.replace(/^\/+/, ""));
    this.banner(`stage source subset to ` + stage);
    const entries = [
      ...STAGE_ENTRIES.map((name) => join(this.options.source, name)),
      ...this.options.playbooks.map((name) => join(this.options.source, name)),
    ];
    const missing = entries.filter((path) => {
      const check = spawnSync("test", ["-e", path]);
      return check.status !== 0;
    });
    if (missing.length) fail(`missing source entries to stage: ` + missing.join(" "));
    // Fresh stage as the target (owns the tree), refill as root with target
    // ownership: the operator's checkout stays untouched and the target never
    // needs to read operator-owned modes.
    this.run(
      `stage clear`,
      this.userSh(`rm -rf ` + quote(stage) + ` && mkdir -p ` + quote(stage)),
    );
    this.run(
      `stage copy`,
      [
        "sudo", "-n", "rsync", "-a",
        `--chown=` + this.options.user + `:` + entry.group,
        ...entries, stage + `/`,
      ],
    );
    this.run(
      `stage verify`,
      this.userSh(
        `test -r ` + quote(join(stage, this.options.playbooks[0]))
          + ` && test -d ` + quote(join(stage, "tasks")),
      ),
    );
  }

  render(): void {
    const stage = join(this.entry?.home ?? "", this.options.stageSubdir.replace(/^\/+/, ""));
    for (const playbook of this.options.playbooks) {
      this.banner(`render ` + playbook + ` as ` + this.options.user);
      const bypasses = ["USERMODE=True", "BINS_RUN_BYPASS=True", "SYSTEMD_THUNK_BYPASS=True"]
        .map((item) => ` -e ` + quote(item)).join("");
      this.run(
        `render ` + playbook,
        this.userSh(
          `cd ` + quote(stage) + ` && exec ansible-playbook -i 'localhost,' -c local `
            + quote(playbook) + bypasses,
        ),
      );
    }
  }

  install(): void {
    this.banner(`install zim2 host (canonical registry donor first)`);
    this.run(
      `zim canonical assemble`,
      this.userSh(`$HOME/.local/opt/zim2-main/bin/config-assemble.sh --context canonical`),
    );
    this.run(
      `zim aggregate install`,
      this.userSh(`exec $HOME/.local/opt/zim2-main/bin/install.sh`, {
        COMPFUZOR_APTLANE_BYPASS: "1",
        COMPFUZOR_ARCHLANE_BYPASS: "1",
      }),
    );
    this.banner(`install mise2 user lane (bash blocks + zim contribution)`);
    this.run(
      `mise2 user install`,
      this.userSh(`$HOME/.local/opt/mise2-main/bin/install-user.sh`),
    );
  }

  disableModules(): void {
    if (!this.options.disableModules.length) {
      console.log(`\n-- module disables: skipped (none)`);
      return;
    }
    this.banner(`disable unavailable-tool modules, rebuild Zim`);
    for (const module of this.options.disableModules) {
      this.run(
        `disable ` + module,
        this.userSh(
          `$HOME/.local/opt/zim2-main/bin/config-inputs.sh disable zimrc/zimrc 55-`
            + quote(module) + `.conf`,
        ),
      );
    }
    this.run(`rebuild zim`, this.userSh(`$HOME/.local/opt/zim2-main/bin/install-zim.sh`));
  }

  miseTool(): void {
    if (!this.options.miseTool) {
      console.log(`\n-- mise tool proof: skipped (none)`);
      return;
    }
    this.banner(`prove mise end-to-end: mise use -g ` + this.options.miseTool);
    this.run(
      `mise tool install`,
      this.userSh(
        `export MISE_CONFIG_DIR=$HOME/.config/mise2/config && exec mise use -g `
          + quote(this.options.miseTool),
      ),
    );
  }

  probe(): void {
    const entry = this.entry ?? fail("target account not resolved yet");
    if (this.options.skipProbe) {
      console.log(`\n-- probe: skipped (--skip-probe)`);
      return;
    }
    this.banner(`verify with zimtest_account.py`);
    this.run(
      `stage probe`,
      [
        "sudo", "-n", "rsync", "-a",
        `--chown=` + this.options.user + `:` + entry.group,
        join(this.options.source, "tests/integration/zimtest_account.py"),
        entry.home + `/zimtest-account.py`,
      ],
    );
    const args = [`--opencode`, this.options.opencode];
    if (this.options.miseTool) args.push(`--mise-tool`, this.options.miseTool);
    args.push(...this.options.probeArgs);
    this.run(
      `account probe`,
      this.userSh(`exec python3 $HOME/zimtest-account.py ` + args.map(quote).join(" ")),
    );
  }

  summary(): void {
    const entry = this.entry ?? fail("target account not resolved yet");
    const tool = this.options.miseTool ? ` --mise-tool ` + this.options.miseTool : "";
    console.log(
      `\n=== ` + this.options.user + ` provisioned; logs: ` + (this.logDir ?? this.resolveLogDir())
        + `\n    explore:  sudo -iu ` + this.options.user
        + `\n    reverify: sudo -u ` + this.options.user + ` -H env -i HOME=` + entry.home
        + ` USER=` + this.options.user + ` LOGNAME=` + this.options.user
        + ` PATH=` + TARGET_PATH + ` python3 ` + entry.home
        + `/zimtest-account.py --opencode ` + this.options.opencode + tool
        + `\n    teardown is manual: user-remove.sh from a rendered user-test`
        + ` deployment (or userdel -r + sudoers cleanup).`,
    );
  }
}

function main(): void {
  const options = parseCli();
  const preflight = spawnSync("sudo", ["-n", "true"]);
  if (preflight.status !== 0) fail("passwordless sudo is required (sudo -n true)");

  const fixture = new Fixture(options);
  fixture.create();
  fixture.stage();
  fixture.render();
  fixture.install();
  fixture.disableModules();
  fixture.miseTool();
  fixture.probe();
  fixture.summary();
}

main();
