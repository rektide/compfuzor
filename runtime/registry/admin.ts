/** Deliberate layer-local controls. Never edit descriptors, replace owners or prune. */
import { rename, unlink, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { captureFile, assertFileGuards, type FileGuard } from "../../files/config/capture.ts";
import {
  inspectDeliveryEntry,
  localLinkDeliveryExecutor,
  physicalParent,
  type DeliveryEntry,
} from "../../files/links/delivery.ts";
import { load, observe, resolveObservations, type ResolvedEntry } from "../discovery/figments.ts";
import { assertId, type Domain, type RegistryPolicy, type RegistryRecord } from "./model.ts";
import { explicitPolicy } from "./policy.ts";
import { projectRegistry } from "./read.ts";

export type AdministrationAction = "enable" | "disable" | "mask" | "unmask";
export type AdministrationRequest<T> = {
  domain: Domain<T>;
  policy: RegistryPolicy;
  id: string;
  action: AdministrationAction;
  /** One configured root, defaulting to the owner's writeRoot; never inferred from the winner. */
  targetRoot?: string;
};
type Effect =
  | { kind: "none" }
  | { kind: "link"; source: string; destination: string }
  | { kind: "rename"; source: string; destination: string }
  | { kind: "unlink"; source: string };
type State = {
  state: "missing" | RegistryRecord<unknown>["state"];
  winner?: string;
  storage?: "active" | "disabled" | "mask";
  metadataEnabled?: boolean;
  error?: string;
};
type Slots = { path: string; entry: DeliveryEntry }[];
export type AdministrationPlan = {
  collection: string;
  policy: RegistryPolicy;
  id: string;
  action: AdministrationAction;
  targetRoot: string;
  disposition: "change" | "current" | "blocked";
  reason: string;
  effect: Effect;
  before: State;
  /** Predicted for a plan, verified after application. Not an activation claim. */
  after: State;
  applied: boolean;
  guard: {
    before: string;
    after: string;
    parents: { path: string; parent: string }[];
    slotsBefore: Slots;
    slotsAfter: Slots;
    filesBefore: FileGuard[];
    filesAfter: FileGuard[];
  };
};

function bind<T>(request: AdministrationRequest<T>) {
  assertId(request.id);
  if (!["enable", "disable", "mask", "unmask"].includes(request.action))
    throw new Error("unknown registry administration action");
  const policy = explicitPolicy(
    request.policy.scope,
    request.policy.roots,
    request.policy.writeRoot,
  );
  if (request.targetRoot !== undefined && !isAbsolute(request.targetRoot))
    throw new Error("targetRoot must be absolute");
  const targetRoot = resolve(request.targetRoot ?? policy.writeRoot);
  if (!policy.roots.includes(targetRoot))
    throw new Error("targetRoot must belong to registry roots");
  return { policy, targetRoot };
}
const topology = (entry: ResolvedEntry | undefined) =>
  JSON.stringify(entry, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value,
  ) ?? "missing";
function state<T>(record: RegistryRecord<T> | undefined, domain: Domain<T>): State {
  if (!record) return { state: "missing" };
  return {
    state: record.state,
    winner: record.source.winner.path,
    storage: record.source.winner.mask
      ? "mask"
      : record.source.winner.disabled
        ? "disabled"
        : "active",
    ...(record.payload === undefined ? {} : { metadataEnabled: domain.enabled(record.payload) }),
    ...(record.error === undefined ? {} : { error: record.error }),
  };
}

export async function planAdministration<T>(
  request: AdministrationRequest<T>,
): Promise<AdministrationPlan> {
  const { policy, targetRoot } = bind(request);
  const view = await observe(policy.roots);
  if (view.roots.some((root) => root.status === "failed"))
    throw new Error("cannot administer an incompletely observed registry; inspect root errors");
  const parents = await Promise.all(
    policy.roots.map(async (root) => {
      const path = join(root, `${request.id}.json`);
      return { path, parent: await physicalParent(path) };
    }),
  );
  if (new Set(parents.map((entry) => entry.parent)).size !== parents.length)
    throw new Error("administration requires physically distinct registry roots");
  const entry = view.entries.find((entry) => entry.identity === request.id);
  const observations = entry?.observations ?? [];
  const filesBefore: FileGuard[] = [];
  for (const item of observations)
    if (!item.mask && !item.error && (item.kind === "file" || item.referent === "file"))
      filesBefore.push((await captureFile(item.path)).guard);
  const selectedView = resolveObservations(view.roots, observations);
  const beforeRecord = (await projectRegistry(request.domain, policy, selectedView)).records[0];
  const before = state(beforeRecord, request.domain);
  const index = policy.roots.indexOf(targetRoot);
  const local = observations.filter((item) => item.root === targetRoot);
  const bounded = resolveObservations(
    view.roots,
    observations.filter((item) => item.rootIndex <= index),
  );
  const selected = bounded.entries[0];
  let effect: Effect = { kind: "none" };
  let disposition: AdministrationPlan["disposition"] = "current";
  let reason = "requested local state is already present";
  const block = (why: string) => {
    disposition = "blocked";
    reason = why;
  };
  if (local.length > 1) block("conflicting target-layer slots; resolve them explicitly first");
  else if (request.action === "unmask") {
    if (local[0]?.mask && !local[0].error) effect = { kind: "unlink", source: local[0].path };
    else reason = "no mask in target layer; no definition or other layer is removed";
  } else if (request.action === "mask") {
    if (local[0]?.mask && !local[0].error) reason = "target-layer mask is already present";
    else if (local.length)
      block(
        "target layer contains a definition; select a separate higher control root (no owner is replaced)",
      );
    else
      effect = {
        kind: "link",
        source: "/dev/null",
        destination: join(targetRoot, `${request.id}.json`),
      };
  } else if (!selected)
    block("no definition at or below target layer; enable/disable never imports a higher override");
  else if (selected.state === "masked")
    block("mask at or below target layer; unmask it explicitly before enable/disable");
  else if (selected.state === "invalid" || selected.state === "conflict")
    block(`definition at or below target layer is ${selected.state}; no fallback is selected`);
  else {
    const record = (await projectRegistry(request.domain, policy, bounded)).records[0]!;
    if (record.state === "invalid") block(`definition is invalid: ${record.error}`);
    else if (
      request.action === "enable" &&
      record.payload !== undefined &&
      !request.domain.enabled(record.payload)
    )
      block(
        "owner metadata enabled:false; change the owner-held declaration or use invocation-only --force-enable (masks still veto)",
      );
    else {
      const source = selected.winner;
      const disabled = request.action === "disable";
      if (local.length) {
        if (source.disabled !== disabled) {
          const destination = disabled
            ? `${source.path}.disabled`
            : join(targetRoot, source.logicalName);
          effect = { kind: "rename", source: source.path, destination };
        }
      } else {
        // Bind the descriptor itself, not a mutable lower registration locator. No payload copy.
        const owner = await realpath(source.path);
        filesBefore.push((await captureFile(owner)).guard);
        effect = {
          kind: "link",
          source: owner,
          destination: join(targetRoot, `${request.id}.json${disabled ? ".disabled" : ""}`),
        };
      }
    }
  }
  const paths = new Set([
    join(targetRoot, `${request.id}.json`),
    join(targetRoot, `${request.id}.json.disabled`),
    ...local.map((item) => item.path),
    ...(effect.kind === "none"
      ? []
      : [effect.kind === "unlink" ? effect.source : effect.destination]),
  ]);
  const slotsBefore: Slots = await Promise.all(
    [...paths].map(async (path) => ({ path, entry: await inspectDeliveryEntry(path) })),
  );
  if (effect.kind === "link" || effect.kind === "rename") {
    const destination = effect.destination;
    if (slotsBefore.find((slot) => slot.path === destination)!.entry.kind !== "missing") {
      block("destination is occupied (including non-discoverable entries); nothing is overwritten");
      effect = { kind: "none" };
    }
  }
  let projected = [...observations];
  if (effect.kind !== "none") {
    disposition = "change";
    const operation = effect;
    if (operation.kind === "unlink")
      projected = projected.filter((item) => item.path !== operation.source);
    else {
      const isMask = operation.kind === "link" && operation.source === "/dev/null";
      const original = isMask
        ? undefined
        : operation.kind === "rename"
          ? local[0]!
          : selected?.winner;
      const disabled = request.action === "disable";
      const physicalName = operation.destination.slice(targetRoot.length + 1);
      const logicalName = disabled ? physicalName.slice(0, -".disabled".length) : physicalName;
      projected = [
        ...projected.filter(
          (item) => operation.kind !== "rename" || item.path !== operation.source,
        ),
        {
          ...original,
          root: targetRoot,
          rootIndex: index,
          path: operation.destination,
          physicalName,
          logicalName,
          stem: request.id,
          extension: ".json",
          disabled,
          hidden: false,
          matched: true,
          mask: isMask,
          ...(operation.kind === "link"
            ? {
                kind: "symlink" as const,
                linkTarget: operation.source,
                referentPath: operation.source,
                referent: isMask ? ("special" as const) : ("file" as const),
              }
            : { kind: original!.kind }),
        },
      ].sort(
        (a, b) =>
          a.rootIndex - b.rootIndex ||
          (a.physicalName < b.physicalName ? -1 : a.physicalName > b.physicalName ? 1 : 0),
      );
    }
    reason =
      operation.kind === "unlink"
        ? "remove only the target-layer mask; retained lower state is revealed"
        : operation.kind === "rename"
          ? "rename only the target-layer slot; descriptor bytes and reference target are retained"
          : operation.source === "/dev/null"
            ? "create a target-layer mask, including for an absent identity; no definition is removed"
            : "reference the exact lower descriptor in the target layer; lower ownership and bytes are retained";
  }
  const afterView = resolveObservations(view.roots, projected);
  const afterEntry = afterView.entries[0];
  const projectedLoad = (source: ResolvedEntry) => {
    if (
      (effect.kind === "link" || effect.kind === "rename") &&
      source.winner.path === effect.destination
    )
      return load(selected!);
    return load(source);
  };
  const after = state(
    (await projectRegistry(request.domain, policy, afterView, projectedLoad)).records[0],
    request.domain,
  );
  if (policy.roots.indexOf(afterEntry?.winner.root ?? "") > index)
    reason += `; higher layer remains authoritative: ${afterEntry!.winner.path}`;
  const slotsAfter = slotsBefore.map((slot) => {
    if (effect.kind === "unlink" && slot.path === effect.source)
      return { ...slot, entry: { kind: "missing" as const } };
    if (effect.kind === "rename") {
      if (slot.path === effect.source) return { ...slot, entry: { kind: "missing" as const } };
      if (slot.path === effect.destination)
        return { ...slot, entry: slotsBefore.find((item) => item.path === effect.source)!.entry };
    }
    if (effect.kind === "link" && slot.path === effect.destination)
      return {
        ...slot,
        entry: { kind: "symlink" as const, target: effect.source, targetPath: effect.source },
      };
    return slot;
  });
  const filesAfter = filesBefore.map((file) =>
    effect.kind === "rename" && file.path === effect.source
      ? { ...file, path: effect.destination }
      : file,
  );
  if (effect.kind === "link" && effect.source !== "/dev/null") {
    const owner = filesBefore.find((file) => file.path === effect.source)!;
    filesAfter.push({
      path: effect.destination,
      parent: parents[index]!.parent,
      kind: "symlink",
      target: effect.source,
      hash: owner.hash,
    });
  }
  const plan: AdministrationPlan = {
    collection: request.domain.collection,
    policy,
    id: request.id,
    action: request.action,
    targetRoot,
    disposition,
    reason,
    effect,
    before,
    after,
    applied: false,
    guard: {
      before: topology(entry),
      after: topology(afterEntry),
      parents,
      slotsBefore,
      slotsAfter,
      filesBefore,
      filesAfter,
    },
  };
  await verify(plan, "before");
  return plan;
}

async function verify(plan: AdministrationPlan, phase: "before" | "after"): Promise<void> {
  for (const expected of plan.guard.parents)
    if ((await physicalParent(expected.path)) !== expected.parent)
      throw new Error("registry root parent changed since administration plan");
  const view = await observe(plan.policy.roots);
  if (view.roots.some((root) => root.status === "failed"))
    throw new Error("registry root failure during administration");
  if (topology(view.entries.find((entry) => entry.identity === plan.id)) !== plan.guard[phase])
    throw new Error(`selected registration changed since administration plan: ${plan.id}`);
  for (const slot of phase === "before" ? plan.guard.slotsBefore : plan.guard.slotsAfter)
    if (JSON.stringify(await inspectDeliveryEntry(slot.path)) !== JSON.stringify(slot.entry))
      throw new Error(`administration slot changed: ${slot.path}`);
  await assertFileGuards(phase === "before" ? plan.guard.filesBefore : plan.guard.filesAfter);
}

/** Best-effort guarded edits, not locks or a multi-operation/native transaction. */
export async function applyAdministration<T>(
  request: AdministrationRequest<T>,
  plan: AdministrationPlan,
): Promise<AdministrationPlan> {
  const bound = bind(request);
  if (
    request.domain.collection !== plan.collection ||
    request.id !== plan.id ||
    request.action !== plan.action ||
    bound.targetRoot !== plan.targetRoot ||
    JSON.stringify(bound.policy) !== JSON.stringify(plan.policy)
  )
    throw new Error("administration request disagrees with admitted plan");
  const view = await observe(plan.policy.roots);
  const already =
    plan.disposition === "change" &&
    topology(view.entries.find((entry) => entry.identity === plan.id)) === plan.guard.after;
  await verify(plan, already ? "after" : "before");
  if (plan.disposition === "blocked") return plan;
  if (!already) {
    const effect = plan.effect;
    if (effect.kind === "link") {
      await localLinkDeliveryExecutor.mkdir(plan.targetRoot);
      // Exclusive creation, unlike replacement delivery: never clobber a late owner.
      await localLinkDeliveryExecutor.symlink(effect.source, effect.destination);
    } else if (effect.kind === "rename") await rename(effect.source, effect.destination);
    else if (effect.kind === "unlink") await unlink(effect.source);
  }
  await verify(plan, "after");
  return { ...plan, applied: true, disposition: already ? "current" : plan.disposition };
}

export async function administer<T>(
  request: AdministrationRequest<T>,
): Promise<AdministrationPlan> {
  return applyAdministration(request, await planAdministration(request));
}
