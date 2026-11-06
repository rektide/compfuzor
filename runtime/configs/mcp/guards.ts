/** Read-only fixed CONFIG inventory guards, also executed at the native commit boundary. */
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify, isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { assertFileGuards, captureFile, type FileGuard } from "../../../files/config/capture.ts";
import type { ConfigInput } from "../../../files/config/context.ts";
import { assertRegistryGuards, type RegistryGuard } from "../../registry/guard.ts";
import { inspectDeliveryEntry, physicalParent } from "../../../files/links/delivery.ts";

const exec = promisify(execFile);
export type Inventory = { input: ConfigInput; files: FileGuard[]; parent?: string };
export type GuardPlan = {
  version: 1;
  files: FileGuard[];
  registries: RegistryGuard[];
  inventories: Inventory[];
  originalHook?: unknown;
};
export async function inventory(input: ConfigInput): Promise<Inventory> {
  if (input.file) return { input, files: [(await captureFile(input.file)).guard] };
  const directory = String(input.directory),
    pattern = String(input.pattern);
  const parent = await physicalParent(join(directory, ".inventory"));
  if ((await inspectDeliveryEntry(directory)).kind === "missing")
    return { input, files: [], parent };
  // Use the runner's exact find grammar (including bracket patterns and dangling
  // links), not a wider JavaScript glob interpretation. No shell interpolation.
  const { stdout } = await exec(
    "find",
    [
      "-L",
      directory,
      "-maxdepth",
      "1",
      "(",
      "-type",
      "f",
      "-o",
      "-type",
      "l",
      ")",
      "-name",
      pattern,
      "-print0",
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  const suffix = input.disabled_suffix;
  if (suffix !== undefined && suffix !== null && typeof suffix !== "string")
    throw new Error("invalid CONFIG disabled suffix");
  const paths = stdout
    .split("\0")
    .filter(Boolean)
    .filter((path) => !suffix || !path.endsWith(suffix))
    .sort();
  return {
    input,
    parent,
    files: await Promise.all(paths.map(async (path) => (await captureFile(path)).guard)),
  };
}
export async function assertInventories(inventories: Inventory[]): Promise<void> {
  for (const expected of inventories) {
    const current = await inventory(expected.input);
    if (!isDeepStrictEqual(current, expected))
      throw new Error(
        `CONFIG input inventory changed: ${expected.input.file ?? expected.input.directory}`,
      );
  }
}
export async function assertPlan(plan: GuardPlan): Promise<void> {
  await assertFileGuards(plan.files);
  await assertRegistryGuards(plan.registries);
  await assertInventories(plan.inventories);
}
export async function validatePlan(path: string): Promise<void> {
  if (!process.env.CONFIG_CANDIDATES_FILE || !process.env.CONFIG_TRANSACTION)
    throw new Error("MCP guard requires native CONFIG candidate map");
  const plan = JSON.parse(await readFile(path, "utf8")) as GuardPlan;
  if (plan.version !== 1) throw new Error("unsupported MCP guard plan");
  await assertPlan(plan);
  if (plan.originalHook) {
    if (typeof plan.originalHook === "string") await exec("bash", ["-c", plan.originalHook]);
    else if (
      Array.isArray(plan.originalHook) &&
      plan.originalHook.every((v) => typeof v === "string") &&
      plan.originalHook.length
    )
      await exec(plan.originalHook[0], plan.originalHook.slice(1));
    else throw new Error("invalid original CONFIG transaction hook");
  }
  await assertPlan(plan);
}
