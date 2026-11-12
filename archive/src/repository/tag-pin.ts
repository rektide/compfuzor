/** Release content pins: follow live movement, preserving displaced exact tips. */
import { createHash } from "node:crypto";
import { mkdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { Effect } from "effect";
import { saveDisplacedTip, type Notice } from "../recovery/harvest.ts";
import { git, utf8Fatal } from "./git.ts";
import { preflight } from "./health.ts";
import {
  commitRev,
  exists,
  isDirectory,
  jj,
  refKey,
  refs,
  revision,
  tagRefs,
  type ExecutionOptions,
} from "./jj.ts";
import { declaredRemotes, mismatchError, reconcile, remoteDiff } from "./remotes.ts";
import { tagSelection, type TagSelection } from "./selection.ts";
import { snapshot } from "./snapshot.ts";
import type { RefreshOptions, RefreshResult } from "./refresh.ts";

export class TagPinError extends Error {
  public readonly notice: Notice;
  public constructor(kind: string, message: string) {
    super(`${kind}: ${message}`);
    this.name = "TagPinError";
    this.notice = { kind, message };
  }
}

const fail = (kind: string, message: string): never => {
  throw new TagPinError(kind, message);
};
const digest = (text: string): string => createHash("sha256").update(text).digest("hex");

export const pinName = (workspace: string, selection: TagSelection): string =>
  `compfuzor/pin/${digest(workspace)}/${digest(`${selection.remote}\0${selection.name}`)}`;

export async function canonicalDestination(path: string): Promise<string> {
  const absolute = resolve(path);
  return (await exists(absolute))
    ? realpath(absolute)
    : join(await canonicalDestination(dirname(absolute)), basename(absolute));
}

/** Transport credentials may survive; Git routing/config injection may not. */
export function tagTransportEnv(
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string | undefined> {
  return Object.fromEntries(
    ["GIT_SSH_COMMAND", "GIT_SSH", "GIT_ASKPASS", "GIT_TERMINAL_PROMPT"].map((key) => [
      key,
      env[key],
    ]),
  );
}

export async function validateTagName(name: string, execution?: ExecutionOptions): Promise<void> {
  const result = await Effect.runPromise(git(["check-ref-format", `refs/tags/${name}`]), {
    signal: execution?.signal,
  });
  if (result.exitCode !== 0)
    fail("tag-pin-invalid", `GIT_TAG/--tag is not a legal Git tag name: ${JSON.stringify(name)}`);
}

export type Advertisement = { object: string; commit: string };

/** ls-remote patterns are filtered again by exact ref identity; a cache is not proof. */
export function decodeAdvertisement(output: string, name: string): Advertisement {
  const wanted = `refs/tags/${name}`;
  const entries = new Map<string, string>();
  for (const line of output.trim().split("\n").filter(Boolean)) {
    const [oid, ref, ...extra] = line.split("\t");
    if (
      extra.length ||
      !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid) ||
      (ref !== wanted && ref !== `${wanted}^{}`) ||
      entries.has(ref)
    ) {
      fail("tag-pin-invalid", `malformed or ambiguous advertisement for ${JSON.stringify(name)}`);
    }
    entries.set(ref, oid);
  }
  const object = entries.get(wanted);
  if (object === undefined)
    return fail("tag-pin-missing", `remote does not advertise tag ${JSON.stringify(name)}`);
  return { object, commit: entries.get(`${wanted}^{}`) ?? object };
}

async function advertisedTag(
  selection: TagSelection,
  execution?: ExecutionOptions,
): Promise<Advertisement> {
  const ref = `refs/tags/${selection.name}`;
  const result = await Effect.runPromise(
    git(["ls-remote", "--exit-code", "--tags", "--", selection.url, ref, `${ref}^{}`], {
      env: tagTransportEnv(),
    }),
    { signal: execution?.signal },
  );
  if (result.exitCode === 2)
    return fail(
      "tag-pin-missing",
      `${selection.name}@${selection.remote} is missing upstream; cached tags are not evidence of existence`,
    );
  if (result.exitCode !== 0) {
    // Do not echo URLs/authentication stderr, which may contain credentials.
    return fail(
      "tag-pin-transport",
      `cannot inspect ${selection.name}@${selection.remote} (git ls-remote exited ${result.exitCode}); check remote connectivity and authentication`,
    );
  }
  return decodeAdvertisement(utf8Fatal(result.stdout), selection.name);
}

async function readPin(
  dest: string,
  name: string,
  execution?: ExecutionOptions,
): Promise<string | undefined> {
  const available = await refs(dest, { readOnly: true }, execution);
  if (
    [...available.values()].some(
      (ref) => ref.name === name && ref.remote !== "-" && ref.remote !== "git" && ref.tracked,
    )
  ) {
    return fail("tag-pin-invalid", `pin bookmark ${name} must not track a remote`);
  }
  const target = available.get(refKey(name, "-"))?.target;
  if (target === "conflict")
    return fail("tag-pin-invalid", `pin bookmark ${name} is conflicted; resolve it deliberately`);
  return target;
}

export async function tagWork(
  dest: string,
  execution?: ExecutionOptions,
): Promise<Awaited<ReturnType<typeof revision>>> {
  await snapshot(dest, execution);
  const work = await revision(dest, "@", execution);
  if (!work.empty || work.conflict || work.parents.length !== 1) {
    return fail(
      "tag-pin-local-work",
      `${dest} has nonempty, conflicted or multi-parent @ (${work.commit}); preserve/rehome local work before deploying a release tag`,
    );
  }
  return work;
}

export type PreparedTag = {
  selection: TagSelection;
  pin: string;
  previous?: string;
  commit: string;
  update: boolean;
  changed: boolean;
  notices: Notice[];
};

/** dest is the existing deployment workspace, or archive only for initial creation. */
export async function prepareTagPin(
  options: RefreshOptions,
  identity: string,
  initial: boolean,
  execution?: ExecutionOptions,
): Promise<PreparedTag> {
  const selection = tagSelection(options)!;
  await validateTagName(selection.name, execution);
  const present = await exists(options.dest);
  const pin = pinName(identity, selection);
  const update = initial || options.update !== "false";
  const urls = declaredRemotes(options.repo, options.remotes);
  const differences = present ? await remoteDiff(options.dest, urls, execution, true) : [];
  if (differences.some((diff) => diff.actual !== null) && !options.reconcileRemotes) {
    throw mismatchError(options.dest, differences, options.repo, options.remotes);
  }
  if (present) await preflight(options.dest, { readOnly: true }, execution);
  const previous = present ? await readPin(options.dest, pin, execution) : undefined;
  const notices: Notice[] = [];
  let changed = false;
  if (!update) {
    if (previous === undefined)
      return fail(
        "tag-pin-unbound",
        `no retained pin for ${selection.name}@${selection.remote} in ${identity}; run once with --update true`,
      );
    if (differences.length) {
      await reconcile(options.dest, differences, execution);
      changed = true;
    }
    return { selection, pin, previous, commit: previous, update, changed, notices };
  }
  const advertised = await advertisedTag(selection, execution);
  if (!present) {
    await mkdir(dirname(options.dest), { recursive: true });
    await jj(
      [
        "git",
        "clone",
        "--colocate",
        "--remote",
        selection.remote,
        "--tag",
        `exact:${JSON.stringify(selection.name)}`,
        ...(options.depth === undefined ? [] : ["--depth", options.depth]),
        "--",
        selection.url,
        options.dest,
      ],
      dirname(options.dest),
      undefined,
      execution,
    );
    notices.push({ kind: "notice", message: `cloned jj-colocated archive ${options.dest}` });
    changed = true;
  }
  const missingRemotes = present
    ? differences
    : await remoteDiff(options.dest, urls, execution, true);
  if (missingRemotes.length) {
    await reconcile(options.dest, missingRemotes, execution);
    changed = true;
  }
  const before = (await tagRefs(options.dest, { readOnly: true }, execution)).get(
    refKey(selection.name, selection.remote),
  );
  await jj(
    [
      "--config",
      "git.abandon-unreachable-commits=false",
      "git",
      "fetch",
      "--remote",
      `exact:${JSON.stringify(selection.remote)}`,
      "--tag",
      `exact:${JSON.stringify(selection.name)}`,
    ],
    options.dest,
    undefined,
    execution,
  );
  const after = (await tagRefs(options.dest, { readOnly: true }, execution)).get(
    refKey(selection.name, selection.remote),
  );
  const checked = await advertisedTag(selection, execution);
  if (advertised.object !== checked.object || advertised.commit !== checked.commit) {
    return fail(
      "tag-pin-raced",
      `${selection.name}@${selection.remote} changed during fetch; retry after stopping other writers`,
    );
  }
  if (after === undefined || after.target === "conflict" || after.target !== checked.commit) {
    return fail(
      "tag-pin-invalid",
      `${selection.name}@${selection.remote} did not resolve to the advertised single commit after fetch`,
    );
  }
  if (before?.target !== after.target) changed = true;
  return { selection, pin, previous, commit: after.target, update, changed, notices };
}

export async function applyTagPin(
  dest: string,
  prepared: PreparedTag,
  execution?: ExecutionOptions,
): Promise<RefreshResult> {
  const work = await tagWork(dest, execution);
  if (!prepared.update && work.parents[0] !== prepared.commit) {
    return fail(
      "tag-pin-local-work",
      `${dest} is not on its retained release pin; --update false cannot switch its source`,
    );
  }
  if (
    prepared.previous !== undefined &&
    work.parents[0] !== prepared.previous &&
    work.parents[0] !== prepared.commit
  ) {
    // An empty child can still sit on unpublished local work. Permit deliberate
    // switching between retained releases, not leaving an unknown local stack.
    const prefix = prepared.pin.slice(0, prepared.pin.lastIndexOf("/") + 1);
    const knownRelease = [...(await refs(dest, { readOnly: true }, execution)).values()].some(
      (ref) => ref.remote === "-" && ref.name.startsWith(prefix) && ref.target === work.parents[0],
    );
    if (!knownRelease)
      return fail(
        "tag-pin-local-work",
        `${dest} has an empty @ on an unrecognized local base ${work.parents[0]}; preserve/rehome that work before selecting a release`,
      );
  }
  if ((await readPin(dest, prepared.pin, execution)) !== prepared.previous) {
    return fail(
      "tag-pin-raced",
      `pin ${prepared.pin} changed during deployment; inspect and retry`,
    );
  }
  const notices = [...prepared.notices];
  let changed = prepared.changed;
  if (prepared.previous !== undefined && prepared.previous !== prepared.commit) {
    const saved = await saveDisplacedTip(
      dest,
      `tag-${prepared.selection.remote}-${prepared.selection.name}`,
      prepared.previous,
      execution,
    );
    notices.push({
      ...saved,
      message: `saved displaced tag target ${prepared.previous} as ${saved.name}`,
    });
    notices.push({
      kind: "tag-pin-moved",
      name: prepared.selection.name,
      target: prepared.commit,
      message: `${prepared.selection.name}@${prepared.selection.remote}: ${prepared.previous} -> ${prepared.commit}; previous release retained as ${saved.name}`,
    });
  }
  if (work.parents[0] !== prepared.commit) {
    const ready = await tagWork(dest, execution);
    if (ready.commit !== work.commit)
      return fail(
        "tag-pin-local-work",
        `${dest} changed while preserving the previous release; inspect local work before retrying`,
      );
    await jj(["new", commitRev(prepared.commit)], dest, undefined, execution);
    changed = true;
    if (prepared.previous === prepared.commit)
      notices.push({
        kind: "tag-pin",
        name: prepared.selection.name,
        target: prepared.commit,
        message: `selected retained ${prepared.selection.name}@${prepared.selection.remote} at ${prepared.commit} in ${dest} (${prepared.pin})`,
      });
  }
  if (prepared.previous !== prepared.commit) {
    await jj(
      [
        "bookmark",
        prepared.previous === undefined ? "create" : "set",
        ...(prepared.previous === undefined ? [] : ["-B"]),
        "-r",
        commitRev(prepared.commit),
        prepared.pin,
      ],
      dest,
      undefined,
      execution,
    );
    changed = true;
    if (prepared.previous === undefined)
      notices.push({
        kind: "tag-pin",
        name: prepared.selection.name,
        target: prepared.commit,
        message: `pinned ${prepared.selection.name}@${prepared.selection.remote} at ${prepared.commit} in ${dest} (${prepared.pin})`,
      });
  }
  const final = await revision(dest, "@", execution);
  if (
    !final.empty ||
    final.conflict ||
    final.parents.length !== 1 ||
    final.parents[0] !== prepared.commit
  ) {
    return fail(
      "tag-pin-local-work",
      `${dest} changed during release selection; inspect working copy before building`,
    );
  }
  return { changed, notices };
}

export async function refreshTag(
  options: RefreshOptions,
  execution?: ExecutionOptions,
): Promise<RefreshResult> {
  options = { ...options, dest: resolve(options.dest) };
  const initial = !(await exists(options.dest));
  if (
    !initial &&
    (!(await isDirectory(join(options.dest, ".jj"))) || !(await exists(join(options.dest, ".git"))))
  ) {
    throw new Error(
      `${options.dest} is not a jj-colocated checkout; prepare it separately before selecting a tag`,
    );
  }
  if (!initial) await tagWork(options.dest, execution);
  const prepared = await prepareTagPin(
    options,
    await canonicalDestination(options.dest),
    initial,
    execution,
  );
  return applyTagPin(options.dest, prepared, execution);
}
