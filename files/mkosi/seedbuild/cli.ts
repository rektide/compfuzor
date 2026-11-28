import { parseArgs } from "node:util";
import { execStage } from "./stages.ts";
import type { Stage } from "./stages.ts";

const commands = {
  prepare: [
    "RUN TREE PROFILE",
    "Resolve inputs and render the chosen git archive as the ordinary user. PROFILE is relative to TREE.",
  ],
  build: [
    "RUN [clean [online|locked-cache] | from-previous GENERATION [online|locked-cache]]",
    "Build the writable desktop tree as root. Defaults to clean and online. Capture stdout and stderr in RUN/logs/mkosi-desktop-tree.log.",
    "locked-cache requires externally prepared run-local APT archives and checksums.",
  ],
  senders: ["RUN", "Make and check the two immutable senders from the built tree as root."],
  image: ["RUN", "Provision the optional cold golden A.raw from the senders as root."],
  verify: [
    "RUN",
    "Boot a cold copy of A.raw or a disposable image under OVMF. Run through sudo from the run's owner.",
  ],
  evidence: ["RUN", "Appraise the existing outputs and write RUN/handoff.json. Does not publish."],
  publish: [
    "RUN",
    "Publish the primary sender and handoff from existing run evidence. Does not regenerate evidence.",
  ],
} satisfies Record<Stage, string[]>;

function isStage(word: string): word is Stage {
  return Object.hasOwn(commands, word);
}

function help(stage?: Stage): string {
  if (stage) {
    const [usage, ...details] = commands[stage];
    return [`Usage: seedbuild ${stage} ${usage}`, "", ...details].join("\n");
  }
  return [
    "Usage: seedbuild COMMAND ...",
    "",
    "Build and appraise desktop seed generations in an explicit run directory.",
    "Each command runs only the named stage; no implicit build or publication.",
    "",
    ...Object.entries(commands).map(([name, [usage]]) => `  ${name} ${usage}`),
    "",
    "Show command help with seedbuild COMMAND --help.",
  ].join("\n");
}

function check(stage: Stage, args: string[]): void {
  if (!args[0]) throw new Error("RUN is required");
  if (args.some((arg) => !arg)) throw new Error("empty positional argument");
  if (stage === "prepare") {
    if (args.length !== 3) throw new Error("expected RUN, TREE and PROFILE");
  } else if (stage === "build") {
    const [, mode = "clean", ...rest] = args;
    if (mode !== "clean" && mode !== "from-previous")
      throw new Error(`unknown build mode: ${mode}`);
    if (mode === "from-previous" && !rest.shift())
      throw new Error("from-previous requires GENERATION");
    if (rest.length > 1) throw new Error("too many arguments");
    if (rest[0] && rest[0] !== "online" && rest[0] !== "locked-cache") {
      throw new Error(`unknown cache mode: ${rest[0]}`);
    }
  } else if (args.length !== 1) {
    throw new Error("expected only RUN");
  }
}

export function main(argv: string[]): number {
  const [name = "", ...args] = argv;
  if (argv.length === 1 && (name === "--help" || name === "-h")) {
    console.log(help());
    return 0;
  }
  if (!isStage(name)) {
    if (name) console.error(`seedbuild: unknown command: ${name}`);
    console.error(help());
    return 2;
  }
  let positionals: string[];
  try {
    const parsed = parseArgs({
      args,
      allowPositionals: true,
      options: { help: { type: "boolean", short: "h" } },
    });
    if (parsed.values.help) {
      console.log(help(name));
      return 0;
    }
    positionals = parsed.positionals;
    check(name, positionals);
  } catch (error) {
    console.error(`seedbuild ${name}: ${(error as Error).message}\n${help(name)}`);
    return 2;
  }
  try {
    execStage(name, positionals);
  } catch (error) {
    console.error(`seedbuild ${name}: ${(error as Error).message}`);
    return 1;
  }
}
