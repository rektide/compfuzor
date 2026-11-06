/** Fixed pre-effects MCP selection. One existing input batch + native transaction per receiver. */
import { dirname, join, resolve } from "node:path";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import {
  captureFile,
  fileText,
  assertFileGuards,
  type FileGuard,
} from "../../../files/config/capture.ts";
import type { ConfigSpec } from "../../../files/config/context.ts";
import {
  withInputBatch,
  preflightInputBatch,
  type InputRegistration,
} from "../../../files/config/registration.ts";
import { runAssemblyResult } from "../../../files/config/assembly.ts";
import { inspect, initialSuffix, validateName } from "../../../files/config-remote/operations.ts";
import {
  inspectDeliveryEntry,
  pathsSharePhysicalEntry,
  pathsSharePhysicalDirectory,
} from "../../../files/links/delivery.ts";
import { shellQuote } from "../../../files/config/keybindings/render.ts";
import { bindRegistryPolicies, type RegistryPolicyPair } from "../../registry/pair.ts";
import type { Scope } from "../../registry/model.ts";
import { inspectRegistry, lookup } from "../../registry/read.ts";
import { registryGuard, assertRegistryGuards, type RegistryGuard } from "../../registry/guard.ts";
import { planRegistration, applyRegistration } from "../../registry/register.ts";
import { mcpProviders, mcpConsumers, selectorPath, bindReceiver, type Offer } from "./registry.ts";
import { portableRecord, incompatibility, text } from "./contract.ts";
import { inventory, assertPlan, type Inventory, type GuardPlan } from "./guards.ts";

export type McpRequest = {
  offer: string;
  audience: Scope;
  targets?: string[];
  records?: string[];
  forceEnable?: boolean;
  registryPolicy?: string;
  registries?: RegistryPolicyPair;
};
export type McpMember = {
  id: string;
  forced: boolean;
  originalState: string;
  spec: ConfigSpec;
  recipe: string;
  runner: string;
  output: string;
  clientOutput: string;
  clientRepresentation: string;
  registrations: InputRegistration[];
  before: GuardPlan;
  after: GuardPlan;
};
export type McpBatch = {
  version: 1;
  kind: "mcp-batch";
  audience: Scope;
  offer: string;
  records: string[];
  members: McpMember[];
  skipped: { id: string; reason: string }[];
  files: FileGuard[];
  registries: RegistryGuard[];
  publication: {
    source: string;
    policy: RegistryPolicyPair["providers"];
    plan: Awaited<ReturnType<typeof planRegistration>>;
  };
};
async function load(path: string) {
  const file = await captureFile(path),
    text = fileText(file);
  if (text === undefined) throw new Error(`missing MCP resource: ${path}`);
  return { file, value: JSON.parse(text) as unknown };
}
async function boundOffer(offer: Offer, descriptor: string) {
  return {
    id: offer.id,
    contract: offer.contract,
    receivers: offer.receivers,
    records: await Promise.all(
      offer.records.map(async (record) => ({
        id: record.id,
        path: await selectorPath(record.source, descriptor),
      })),
    ),
  };
}
function unique(values: string[] | undefined, label: string) {
  if (values && new Set(values).size !== values.length)
    throw new Error(`duplicate ${label} selection`);
}
export async function admitMcpOffer(request: McpRequest): Promise<McpBatch> {
  unique(request.targets, "receiver");
  unique(request.records, "record");
  const offerPath = resolve(request.offer),
    loaded = await load(offerPath),
    offer = mcpProviders.decode(loaded.value);
  const bound = await boundOffer(offer, offerPath);
  const pair = await bindRegistryPolicies(
    request.audience,
    request.registryPolicy,
    request.registries,
    { providers: mcpProviders.collection, consumers: mcpConsumers.collection },
  );
  const publicationRequest = { domain: mcpProviders, policy: pair.providers, source: offerPath };
  const publicationPlan = await planRegistration(publicationRequest);
  if (publicationPlan.disposition === "blocked")
    throw new Error(`provider publication blocked: ${publicationPlan.reason}`);
  if (["masked", "invalid", "conflict"].includes(publicationPlan.effective.state))
    throw new Error(`provider is ${publicationPlan.effective.state}`);
  const providers = await inspectRegistry(mcpProviders, pair.providers);
  if (!providers.complete) throw new Error("incomplete provider registry");
  const effective = providers.records.find((r) => r.id === offer.id);
  const files = [loaded.file.guard, ...pair.guards];
  if (effective) {
    if (!effective.payload) throw new Error(`provider is ${effective.state}`);
    if (
      JSON.stringify(await boundOffer(effective.payload, effective.source.winner.path)) !==
      JSON.stringify(bound)
    )
      throw new Error("effective provider redirects owned operative offer");
    files.push((await captureFile(effective.source.winner.path)).guard);
  }
  if ((offer.enabled === false || effective?.state === "disabled") && !request.forceEnable)
    throw new Error("provider disabled; use --force-enable");
  const requestedRecords = request.records ?? bound.records.map((r) => r.id);
  if (
    !requestedRecords.length ||
    requestedRecords.some((id) => !bound.records.some((r) => r.id === id))
  )
    throw new Error("unknown/empty selected MCP record set");
  const records = [];
  for (const id of requestedRecords) {
    const selected = bound.records.find((r) => r.id === id)!,
      loaded = await load(selected.path);
    files.push(loaded.file.guard);
    records.push({
      id,
      source: await realpath(selected.path),
      value: portableRecord(loaded.value),
      hash: loaded.file.guard.hash,
    });
  }
  if (
    request.targets &&
    offer.receivers &&
    request.targets.some((id) => !offer.receivers!.includes(id))
  )
    throw new Error("target outside authored receiver subset");
  const explicit = request.targets ?? offer.receivers;
  const snapshot = await inspectRegistry(mcpConsumers, pair.consumers);
  if (!snapshot.complete) throw new Error("incomplete consumer registry");
  // Invalid observed declarations are not silently treated as incompatible formats.
  for (const r of snapshot.records)
    if (["invalid", "conflict"].includes(r.state))
      throw new Error(`receiver ${r.id} is ${r.state}: ${r.error ?? "invalid declaration"}`);
  const candidates = explicit
    ? explicit.map((id) => lookup(snapshot, id))
    : [...snapshot.records].sort((a, b) => a.id.localeCompare(b.id));
  const members: McpMember[] = [],
    skipped: McpBatch["skipped"] = [];
  const registries = [publicationPlan.expectation];
  for (const record of candidates) {
    if (record.state === "masked" || (record.state === "disabled" && !request.forceEnable)) {
      if (explicit) throw new Error(`receiver ${record.id} is ${record.state}`);
      skipped.push({ id: record.id, reason: record.state });
      continue;
    }
    if (!record.payload) throw new Error(`unusable receiver ${record.id}`);
    const receiver = record.payload;
    if (receiver.audience !== request.audience) throw new Error("receiver audience mismatch");
    const descriptor = await load(record.source.winner.path);
    if (JSON.stringify(mcpConsumers.decode(descriptor.value)) !== JSON.stringify(receiver))
      throw new Error("receiver changed during admission");
    const specPath = await selectorPath(receiver.config.spec, record.source.winner.path),
      specFile = await load(specPath);
    const binding = bindReceiver(receiver, specFile.value as ConfigSpec);
    const reason = records
      .map((r) => {
        const unsupported = incompatibility(r.value, receiver.accepts);
        if (unsupported) return unsupported;
        try {
          validateName(binding.remote, record.id, r.id + ".json");
        } catch (error) {
          return error instanceof Error ? error.message : String(error);
        }
        return undefined;
      })
      .find(Boolean);
    if (reason) {
      if (explicit) throw new Error(`receiver ${record.id}: ${reason}`);
      skipped.push({ id: record.id, reason });
      continue;
    }
    const runner = await selectorPath(receiver.config.runner, record.source.winner.path);
    const recipe = receiver.config.recipe;
    const leaf = text(
      binding.spec.configs[recipe].leaf ?? join(dirname(runner), "../internal/config", recipe),
      "CONFIG leaf",
    );
    const ownFiles = [
      descriptor.file.guard,
      specFile.file.guard,
      (await captureFile(runner)).guard,
      (await captureFile(leaf)).guard,
    ];
    if (!ownFiles[2].hash || !ownFiles[3].hash)
      throw new Error(`receiver ${record.id} missing runner/leaf`);
    const registrations: InputRegistration[] = [],
      slotGuards: FileGuard[] = [],
      replacements = new Map<string, FileGuard>();
    for (const r of records) {
      const name = r.id + ".json";
      validateName(binding.remote, record.id, name);
      const slots = await inspect(binding.remote, record.id, name),
        previous = slots.active ?? slots.disabled;
      if (previous && (await realpath(previous.path)) !== r.source)
        throw new Error(
          `foreign MCP source collision: ${record.id}/${name}: ${previous.target} versus ${r.source}`,
        );
      const destination = join(binding.remote.directory, name),
        suffix = binding.remote.disabled_suffix ?? undefined;
      const disabled = !!slots.disabled || (!previous && !!initialSuffix(binding.remote));
      const chosen = disabled ? destination + suffix : destination;
      registrations.push({
        source: r.source,
        destination,
        strategy: "link",
        disabledSuffix: suffix,
        initiallyDisabled: !!initialSuffix(binding.remote),
      });
      for (const path of [destination, ...(suffix ? [destination + suffix] : [])]) {
        const guard = (await captureFile(path)).guard;
        slotGuards.push(guard);
        replacements.set(
          path,
          path === chosen
            ? { path, parent: guard.parent, kind: "symlink", target: r.source, hash: r.hash }
            : guard,
        );
      }
    }
    const inventories = await Promise.all(binding.spec.configs[recipe].inputs.map(inventory));
    const afterInventories: Inventory[] = inventories.map((inv) => {
      const updated = inv.files.filter((f) => !replacements.has(f.path));
      if (inv.input.directory === binding.remote.directory)
        for (const r of registrations) {
          const f = replacements.get(r.destination)!;
          if (f.kind !== "missing") updated.push(f);
        }
      return {
        ...inv,
        files: updated.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
      };
    });
    const guard = registryGuard(pair.consumers, record.source);
    registries.push(guard);
    const client = await inspectDeliveryEntry(binding.clientOutput);
    members.push({
      id: record.id,
      originalState: record.state,
      forced: record.state === "disabled",
      spec: binding.spec,
      recipe,
      runner,
      output: binding.output,
      clientOutput: binding.clientOutput,
      clientRepresentation:
        client.kind === "symlink" ? "symlink (may observe canonical updates)" : client.kind,
      registrations,
      before: { version: 1, files: [...ownFiles, ...slotGuards], registries: [guard], inventories },
      after: {
        version: 1,
        files: [...ownFiles, ...replacements.values()],
        registries: [guard],
        inventories: afterInventories,
        originalHook: binding.spec.transaction_validate,
      },
    });
  }
  if (members.length > 128) throw new Error("MCP receiver batch exceeds bound");
  // Cross-receiver membership/output aliases and donor destruction fail before publication.
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    await preflightInputBatch(member.registrations);
    for (const reg of member.registrations)
      for (const r of records)
        if (await pathsSharePhysicalEntry(reg.destination, r.source))
          throw new Error("MCP input aliases donor");
    for (let j = 0; j < i; j++) {
      const other = members[j];
      if (
        (await pathsSharePhysicalDirectory(
          dirname(member.registrations[0].destination),
          dirname(other.registrations[0].destination),
        )) ||
        (await pathsSharePhysicalEntry(member.output, other.output))
      )
        throw new Error("MCP receivers alias canonical input/output ownership");
    }
    for (const other of members)
      for (const inv of other.before.inventories) {
        if (
          inv.input.directory &&
          (await pathsSharePhysicalDirectory(dirname(member.output), inv.input.directory))
        )
          throw new Error("MCP canonical output overlaps a selected input directory");
        for (const file of inv.files)
          if (await pathsSharePhysicalEntry(member.output, file.path))
            throw new Error("MCP canonical output aliases selected CONFIG input");
      }
    for (const other of members)
      for (const reg of other.registrations)
        for (const path of [
          reg.destination,
          ...(reg.disabledSuffix ? [reg.destination + reg.disabledSuffix] : []),
          reg.source,
        ])
          if (await pathsSharePhysicalEntry(member.output, path))
            throw new Error("MCP canonical output aliases input/source");
  }
  const batch: McpBatch = {
    version: 1,
    kind: "mcp-batch",
    audience: request.audience,
    offer: offer.id,
    records: requestedRecords,
    members,
    skipped,
    files,
    registries,
    publication: { source: offerPath, policy: pair.providers, plan: publicationPlan },
  };
  await assertFileGuards(files);
  await assertRegistryGuards(registries);
  for (const m of members) await assertPlan(m.before);
  return batch;
}
export type McpResult = {
  id: string;
  status: "updated" | "failed" | "uncertain";
  clientRepresentation: string;
  error?: string;
};
export async function runMcpOffer(
  batch: McpBatch,
  validatorCommand: string[],
): Promise<{ code: number; results: McpResult[] }> {
  await assertFileGuards(batch.files);
  await assertRegistryGuards(batch.registries);
  for (const m of batch.members) await assertPlan(m.before);
  await applyRegistration(
    { domain: mcpProviders, source: batch.publication.source, policy: batch.publication.policy },
    batch.publication.plan,
  );
  const results: McpResult[] = [];
  for (const member of batch.members) {
    let workspace: string | undefined;
    let committed = false;
    try {
      await assertFileGuards(batch.files);
      await assertRegistryGuards(batch.registries);
      await assertPlan(member.before);
      workspace = await mkdtemp(join(tmpdir(), "mcp-guard-"));
      const outcome = await withInputBatch(
        member.registrations,
        async () => {
          const plan = {
            ...member.after,
            files: [...member.after.files, ...batch.files],
            registries: batch.registries,
          };
          await assertPlan(plan);
          const path = join(workspace!, "plan.json");
          await writeFile(path, JSON.stringify(plan), { mode: 0o600 });
          const outcome = await runAssemblyResult({
            spec: {
              ...member.spec,
              transaction_validate: [...validatorCommand, "validate", "--plan", path]
                .map(shellQuote)
                .join(" "),
            },
            contextName: "canonical",
            names: [member.recipe],
            runner: member.runner,
            stdio: "pipe",
          });
          committed = outcome.code === 0;
          return outcome;
        },
        { success: (result) => result.code === 0 },
      );
      if (outcome.code)
        throw new Error(
          `CONFIG transaction failed (${outcome.code}): ${outcome.stderr.toString().trim()}`,
        );
      results.push({
        id: member.id,
        status: "updated",
        clientRepresentation: member.clientRepresentation,
      });
    } catch (error) {
      results.push({
        id: member.id,
        status: committed ? "uncertain" : "failed",
        clientRepresentation: member.clientRepresentation,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (workspace)
        try {
          await rm(workspace, { recursive: true, force: true });
        } catch (error) {
          const result = results[results.length - 1];
          result.status = committed ? "uncertain" : "failed";
          result.error = `${result.error ?? ""} guard workspace cleanup failed: ${String(error)}; inspect before retry`;
        }
    }
  }
  return { code: results.some((r) => r.status !== "updated") ? 1 : 0, results };
}
