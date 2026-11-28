import { fileURLToPath } from "node:url";

export type Stage = "prepare" | "build" | "senders" | "image" | "verify" | "evidence" | "publish";

const scripts = {
  prepare: "seed-clean-build.sh",
  build: "seed-clean-build.sh",
  senders: "seed-clean-install.sh",
  image: "seed-clean-install.sh",
  verify: "seed-clean-install.sh",
  evidence: "seed-clean-evidence.py",
  publish: "seed-clean-evidence.py",
} satisfies Record<Stage, string>;

export function execStage(stage: Stage, args: string[]): never {
  const file = fileURLToPath(new URL(`../${scripts[stage]}`, import.meta.url));
  // No wrapper remains between sudo (or the terminal) and the original stage.
  // It retains its signal, exit, stdio, namespace and cleanup semantics.
  if (!process.execve)
    throw new Error(
      "the builder needs a host Node with execve support (Linux, Node 22.18+ or 24+)",
    );
  process.execve(file, [file, stage, ...args, ...(stage === "prepare" ? [process.execPath] : [])]);
  throw new Error(`execve unexpectedly returned: ${file}`);
}
