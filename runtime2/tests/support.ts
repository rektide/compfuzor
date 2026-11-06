import { mkdtemp, rm } from "node:fs/promises";
import { type Binding } from "../core/binding.ts";
import { fileURLToPath } from "node:url";
export const sourceRoot = fileURLToPath(new URL("../", import.meta.url));
export const binding = (root: string): Binding => ({
  provider: {
    id: "runtime2-test",
    root: "/provider/is/not/the/workload",
    revision: "source",
    protocol: "runtime2/native-v2",
    resources: {},
  },
  workload: null,
  target: { id: root, root },
  execution: {
    kind: "local",
    cwd: root,
    tools: { node: process.execPath, sh: "/bin/sh", cc: "/usr/bin/cc" },
    env: { PATH: "/usr/bin:/bin", HOME: root },
  },
});
export async function temporary(): Promise<{ root: string; cleanup: () => Promise<void> }> {
  const root = await mkdtemp("/tmp/opencode/runtime2-");
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}
