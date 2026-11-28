import type { Archives } from "./debian.ts";

export type PinSet = Record<string, string | undefined>;
export type Archive = { file: string; url: string; bytes: number; sha256: string };
type Input<T> = { value: T; origin: string; how?: string };
type KernelInput = Input<string> & {
  version: string;
  path: string;
  source: string;
  archive: Archive;
  sha256From: { InRelease: string; sha256: string };
};
type NodeInput = Input<string> & {
  source: string | null;
  archive: Archive;
  sha256From: { url: string; signedBy: string; pinned: boolean };
};
type MiseInput = Input<string> & { source: string | null; archive: Archive; sha256From: string };
export type Inputs = {
  snapshot: Input<string | null>;
  mirror: Input<string>;
  aptProxy: Input<string | null>;
  date: Input<string>;
  renderCommit: Input<string> & { required: true };
  k2: KernelInput;
  node: NodeInput;
  mise: MiseInput;
};
export type Resolved = {
  schema: 1;
  resolvedAt: string;
  pins: PinSet;
  archives: Archives;
  inputs: Inputs;
  suites: { suite: string; url: string; sha256: string }[];
};

export const SAFE: RegExp = /^[A-Za-z0-9._:/+~-]*$/;

export function readPins(text: string): PinSet {
  const pins: PinSet = Object.create(null);
  for (const line of text.split(/\r?\n/).map((value) => value.trim())) {
    if (!line || line.startsWith("#")) continue;
    const field = /^([a-z0-9_]+)=(.*)$/.exec(line);
    if (!field || Object.hasOwn(pins, field[1]))
      throw new Error(`not a KEY=VALUE pin line: ${JSON.stringify(line)}`);
    pins[field[1]] = field[2];
  }
  return pins;
}

/** The recipe's simple top-level profile setting; prepare also checks rendered ProxyUrl. */
export function profileProxy(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const match = /^APT_PROXY:[ \t]*(?:'([^']*)'|"([^"]*)"|([^ \t#]*))/.exec(line);
    if (match) {
      const value = match[1] ?? match[2] ?? match[3];
      return ["~", "null", "Null", "NULL"].includes(value) ? "" : value;
    }
  }
  return "";
}

export function dateOf(stamp: string): Date {
  if (!/^[0-9]{8}$/.test(stamp) || stamp.startsWith("0000"))
    throw new Error(`date: not a build stamp: ${stamp}`);
  const day = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  const date = new Date(`${day}T00:00:00.000Z`);
  if (!Number.isFinite(+date) || !date.toISOString().startsWith(day))
    throw new Error(`date: not a build stamp: ${stamp}`);
  return date;
}

function versions(record: Pick<Resolved, "inputs" | "resolvedAt">): [string, string] {
  const date = dateOf(record.inputs.date.value);
  const now = new Date(record.resolvedAt);
  date.setUTCHours(now.getUTCHours(), now.getUTCMinutes());
  const name = (start: Date): string =>
    start.toISOString().slice(0, 16).replaceAll("-", "").replace(":", "").replace("T", "-");
  return [name(date), name(new Date(+date + 60_000))];
}

/** The shell sources these assignments instead of depending on a JSON parser. */
export function shellLines(record: Pick<Resolved, "inputs" | "resolvedAt">): string[] {
  const inputs = record.inputs,
    [v1, v2] = versions(record);
  const values = {
    v1,
    v2,
    snapshot: inputs.snapshot.value ?? "",
    mirror: inputs.mirror.value,
    apt_proxy: inputs.aptProxy.value ?? "",
    date: inputs.date.value,
    render_commit: inputs.renderCommit.value,
    node: inputs.node.value,
    node_sha256: inputs.node.archive.sha256,
    mise: inputs.mise.value,
    mise_sha256: inputs.mise.archive.sha256,
    k2: inputs.k2.value,
  };
  return Object.entries(values).map(([key, value]) => {
    if (typeof value !== "string" || !SAFE.test(value)) {
      throw new Error(`${key}: not a value the shell steps can source: ${JSON.stringify(value)}`);
    }
    return `${key}=${value}`;
  });
}
