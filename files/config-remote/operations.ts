/** Importable link-only remote admission, shared with the direct CONFIG CLI. */
import { lstat, readlink } from "node:fs/promises";
import { basename, join } from "node:path";
export type Remote = {
  config: string;
  directory: string;
  pattern: string;
  disabled_suffix: string | null;
  initial?: string;
};
export type LinkState = { path: string; target: string } | undefined;
async function linkState(path: string): Promise<LinkState> {
  try {
    if (!(await lstat(path)).isSymbolicLink())
      throw new Error(`managed destination is not a symlink: ${path}`);
    return { path, target: await readlink(path) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
export function matches(pattern: string, value: string): boolean {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replaceAll("*", ".*").replaceAll("?", ".")}$`).test(value);
}
export function validateName(remote: Remote, target: string, name: string): void {
  if (!name || basename(name) !== name || name === "." || name === "..")
    throw new Error(`invalid remote filename: ${name}`);
  if (remote.disabled_suffix && name.endsWith(remote.disabled_suffix))
    throw new Error(
      `remote filename must not include disabled suffix ${remote.disabled_suffix}: ${name}`,
    );
  if (!matches(remote.pattern, name))
    throw new Error(`${name} does not match ${target} pattern ${remote.pattern}`);
}
export function initialSuffix(remote: Remote): string | undefined {
  if (!remote.initial) return undefined;
  if (remote.initial !== "disabled")
    throw new Error(`unsupported remote initial state: ${remote.initial}`);
  if (!remote.disabled_suffix)
    throw new Error("remote initial disabled requires a disabled suffix");
  return remote.disabled_suffix;
}
export async function inspect(
  remote: Remote,
  target: string,
  name: string,
): Promise<{ active: LinkState; disabled: LinkState }> {
  validateName(remote, target, name);
  const activePath = join(remote.directory, name);
  const [active, disabled] = await Promise.all([
    linkState(activePath),
    remote.disabled_suffix ? linkState(activePath + remote.disabled_suffix) : undefined,
  ]);
  if (active && disabled)
    throw new Error(`both active and disabled remote links exist: ${target}/${name}`);
  return { active, disabled };
}
