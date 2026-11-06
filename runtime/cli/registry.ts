#!/usr/bin/env node
/** Runnable Router inspection/owner-registration frontend. Domain execution remains downstream. */
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename } from "node:path";
import {
  argument,
  command,
  multiple,
  name,
  option,
  parse,
  route,
  routes,
  schema,
  toggle,
} from "@bomb.sh/router";
import { RootCommand } from "@bomb.sh/tab";
import { Schema } from "effect";
import { keybindingConsumers, keybindingProviders } from "../keybindings/registry.ts";
import { zimProviders } from "../zim/registry.ts";
import { explicitPolicy, registryPolicy } from "../registry/policy.ts";
import { inspectRegistry, lookup } from "../registry/read.ts";
import { planRegistration, applyRegistration } from "../registry/register.ts";
import { planAdministration, applyAdministration } from "../registry/admin.ts";
import type { Domain, Scope } from "../registry/model.ts";
import { shellQuote } from "../../files/config/keybindings/render.ts";
import { bindRegistryPolicies } from "../keybindings/policy.ts";
import { mcpConsumers, mcpProviders } from "../configs/mcp/registry.ts";
import { fileConsumers, fileProviders } from "../configs/files/registry.ts";

const definitions = [
  { name: "keybinding-providers", domain: keybindingProviders },
  { name: "keybinding-consumers", domain: keybindingConsumers },
  { name: "zim-providers", domain: zimProviders },
  { name: "config-mcp-providers", domain: mcpProviders },
  { name: "config-mcp-consumers", domain: mcpConsumers },
  { name: "config-file-providers", domain: fileProviders },
  { name: "config-file-consumers", domain: fileConsumers },
] as const satisfies readonly { name: string; domain: Domain<unknown> }[];
const text = Schema.toStandardSchemaV1(Schema.String);
const strings = Schema.toStandardSchemaV1(Schema.UndefinedOr(Schema.Array(Schema.String)));
const optionalText = Schema.toStandardSchemaV1(Schema.UndefinedOr(Schema.String));
const scope = Schema.toStandardSchemaV1(Schema.Literals(["user", "system"]));
const collection = Schema.toStandardSchemaV1(
  Schema.Literals(definitions.map((entry) => entry.name)),
);
const common = () =>
  [
    option(name("collection"), schema(collection)),
    option(name("scope"), schema(scope)),
    option(name("root"), multiple(), schema(strings)),
    option(name("write-root"), schema(optionalText)),
    option(name("registry-policy"), schema(optionalText)),
    toggle(name("json")),
  ] as const;
const adminVerbs = ["enable", "disable", "mask", "unmask"] as const;
const verbs = ["list", "explain", "register", "status", ...adminVerbs, "complete"] as const;
const administration = <const V extends (typeof adminVerbs)[number]>(verb: V) =>
  command(
    name(verb),
    argument(name("id"), schema(text)),
    option(name("target-root"), schema(optionalText)),
    toggle(name("dry-run")),
    ...common(),
  );
const registryRoute = route(
  name("registry"),
  routes(
    command(name("list"), ...common()),
    command(name("explain"), argument(name("id"), schema(text)), ...common()),
    command(name("register"), option(name("source"), schema(text)), ...common()),
    command(name("status"), option(name("source"), schema(text)), ...common()),
    administration("enable"),
    administration("disable"),
    administration("mask"),
    administration("unmask"),
    command(name("complete"), option(name("word"), multiple(), schema(strings)), ...common()),
  ),
);

export const REGISTRY_USAGE: string = `Registry inspection, owner registration and persistent administration (no native installation)
node runtime/cli/registry.ts <list|explain ID|register|status|enable ID|disable ID|mask ID|unmask ID|complete> \\
  --collection <${definitions.map((entry) => entry.name).join("|")}> --scope <user|system>
  [--root /absolute/low --root /absolute/high --write-root /absolute/low] [--json]
register/status require --source /absolute/owner/descriptor.json
Explicit roots replace XDG lookup; write-root must be one of those roots.
enable/disable/mask/unmask accept --target-root /configured/root and --dry-run.
The target defaults to write-root, never the effective winner; higher controls remain authoritative.
enable/disable retain payloads; enabled:false requires an owner edit, not a registry override.
mask needs an empty target layer (or an existing mask); unmask removes only that layer's mask.
complete <bash|zsh|fish|powershell> prints shell setup; complete -- WORDS handles tab's protocol.
Repeated --word values remain available for isolated completion probes.`;

export async function main(
  argv: string[],
  env: Record<string, string | undefined> = { ...process.env },
): Promise<number> {
  if (argv[0] === "complete" && argv[1] === "--") {
    const words = argv.slice(2);
    const options = new Map([
      ["--collection", "keybinding-consumers"],
      ["--scope", "user"],
    ]);
    const roots: string[] = [];
    for (let i = 0; i < words.length; i++) {
      const token = words[i]!;
      const equals = token.indexOf("=");
      const key = equals === -1 ? token : token.slice(0, equals);
      const value = equals === -1 ? words[i + 1] : token.slice(equals + 1);
      if (
        ["--collection", "--scope", "--root", "--write-root", "--registry-policy"].includes(key) &&
        value &&
        !value.startsWith("--")
      ) {
        if (key === "--collection" && !definitions.some((entry) => entry.name === value)) continue;
        if (key === "--scope" && value !== "user" && value !== "system") continue;
        if (key === "--root") roots.push(value);
        else options.set(key, value);
        if (equals === -1) i++;
      }
    }
    if (!roots.length) options.delete("--write-root");
    return main(
      [
        "complete",
        ...[...options].flatMap(([key, value]) => [key, value]),
        ...roots.flatMap((root) => ["--root", root]),
        ...words.map((word) => `--word=${word}`),
      ],
      env,
    );
  }
  if (argv[0] === "complete" && ["bash", "zsh", "fish", "powershell"].includes(argv[1] ?? "")) {
    new RootCommand().setup(
      "compfuzor-registry",
      `${shellQuote(process.execPath)} ${shellQuote(process.argv[1]!)}${basename(process.argv[1]!).startsWith("compfuzor-runtime.") ? " registry" : ""}`,
      argv[1]!,
    );
    return 0;
  }
  const parsed = parse(registryRoute, { argv });
  if (!parsed.ok) {
    console.error(JSON.stringify(parsed));
    return 2;
  }
  if (parsed.method !== "execute") {
    console.log(REGISTRY_USAGE);
    return 0;
  }
  const model = parsed.model;
  const domain: Domain<unknown> = definitions.find(
    (entry) => entry.name === model.collection,
  )!.domain;
  const audience: Scope = model.scope;
  if (!model.root?.length && model["write-root"] !== undefined)
    throw new Error("--write-root requires explicit --root values");
  if (model["registry-policy"] && model.root?.length)
    throw new Error("choose explicit roots or registry policy pair");
  const pair = model["registry-policy"]
    ? await bindRegistryPolicies(
        audience,
        model["registry-policy"],
        undefined,
        model.collection.startsWith("config-mcp-")
          ? { providers: mcpProviders.collection, consumers: mcpConsumers.collection }
          : model.collection.startsWith("config-file-")
            ? { providers: fileProviders.collection, consumers: fileConsumers.collection }
            : undefined,
      )
    : undefined;
  if (pair && model.collection === "zim-providers")
    throw new Error("paired policies do not select Zim roots");
  const policy = pair
    ? model.collection.endsWith("-providers")
      ? pair.providers
      : pair.consumers
    : model.root?.length
      ? explicitPolicy(audience, model.root, model["write-root"] ?? model.root[0]!)
      : registryPolicy(domain.collection, audience, env);
  if (
    parsed.route === "/enable" ||
    parsed.route === "/disable" ||
    parsed.route === "/mask" ||
    parsed.route === "/unmask"
  ) {
    const adminAction = adminVerbs.find((verb) => parsed.route === `/${verb}`)!;
    const request = {
      domain,
      policy,
      id: parsed.model.id,
      action: adminAction,
      targetRoot: parsed.model["target-root"],
    };
    const planned = await planAdministration(request);
    if (pair) {
      planned.guard.filesBefore.push(...pair.guards);
      planned.guard.filesAfter.push(...pair.guards);
    }
    const plan = parsed.model["dry-run"] ? planned : await applyAdministration(request, planned);
    const effect = plan.effect;
    const change =
      effect.kind === "none"
        ? "no local edit"
        : effect.kind === "unlink"
          ? `unlink ${effect.source}`
          : `${effect.kind} ${effect.source} -> ${effect.destination}`;
    const describe = (state: typeof plan.before) =>
      `${state.state}\t${state.winner ?? "(absent)"}\tstorage:${state.storage ?? "none"}\tmetadata:${state.metadataEnabled === undefined ? "unavailable" : state.metadataEnabled}`;
    console.log(
      model.json
        ? JSON.stringify(plan, null, 2)
        : `${plan.id}\t${plan.action}\t${plan.disposition}\t${plan.applied ? "applied" : "planned"}\ttarget:${plan.targetRoot}\n` +
            `before:${describe(plan.before)}\nafter:${describe(plan.after)}\n${change}\n${plan.reason}`,
    );
    return plan.disposition === "blocked" ? 1 : 0;
  }
  if (parsed.route === "/register" || parsed.route === "/status") {
    const request = { domain, policy, source: parsed.model.source };
    const planned = await planRegistration(request);
    if (pair) planned.expectation.files = [...(planned.expectation.files ?? []), ...pair.guards];
    const plan = parsed.route === "/register" ? await applyRegistration(request, planned) : planned;
    console.log(
      model.json
        ? JSON.stringify(plan, null, 2)
        : `${plan.id}\t${plan.disposition}\tlocal:${plan.participation}\teffective:${plan.effective.state}\t${plan.destination}\n${plan.reason}`,
    );
    return plan.disposition === "blocked"
      ? 1
      : parsed.route === "/status" && plan.disposition === "create"
        ? 1
        : 0;
  }
  const snapshot = await inspectRegistry(domain, policy);
  if (parsed.route === "/complete") {
    if (!snapshot.complete)
      throw new Error("completion unavailable: registry root acquisition failed");
    const tab = new RootCommand();
    // Await observation before tab's synchronous callbacks; execution still reobserves.
    for (const verb of verbs) {
      const entry = tab.command(verb, `${verb} registry`);
      entry.option("collection", "Rendezvous", (complete) => {
        for (const definition of definitions)
          complete(definition.name, definition.domain.collection);
      });
      entry.option("scope", "Audience", (complete) => {
        complete("user", "invocation XDG");
        complete("system", "system roots only");
      });
      entry.option("root", "Explicit registry root");
      entry.option("write-root", "Owner publication root");
      entry.option("registry-policy", "Owned paired registry policy");
      entry.option("json", "Structured result");
      if (verb === "explain" || adminVerbs.some((action) => action === verb))
        entry.argument("id", (complete) => {
          for (const record of snapshot.records) complete(record.id, record.state);
        });
      if (adminVerbs.some((action) => action === verb)) {
        entry.option("target-root", "Layer to edit", (complete) => {
          for (const root of policy.roots)
            complete(
              root,
              root === policy.writeRoot ? "default writable layer" : "explicit control layer",
            );
        });
        entry.option("dry-run", "Explain without writing");
      }
    }
    tab.parse([...(parsed.model.word ?? [])]);
    return 0;
  }
  const result = parsed.route === "/explain" ? lookup(snapshot, parsed.model.id) : snapshot;
  if (model.json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const root of snapshot.roots.filter((entry) => entry.status !== "ok"))
      console.log(
        `root\t${root.status}\t${root.root}\t${root.error?.message ?? root.detail ?? ""}`,
      );
    const records =
      parsed.route === "/explain" ? [lookup(snapshot, parsed.model.id)] : snapshot.records;
    for (const record of records) {
      console.log(
        `${record.id}\t${record.state}\t${record.source.winner.path}${record.error ? `\t${record.error}` : ""}`,
      );
      if (parsed.route === "/explain")
        for (const observed of record.source.observations)
          console.log(
            `  ${observed.path}\t${observed.mask ? "mask" : observed.disabled ? "disabled slot" : observed.kind}`,
          );
    }
  }
  return snapshot.complete ? 0 : 2;
}

const argvPath = process.argv[1];
if (argvPath) {
  void Promise.all([realpath(argvPath), realpath(fileURLToPath(import.meta.url))]).then(
    ([invoked, module]) => {
      if (invoked === module)
        return main(process.argv.slice(2)).then((code) => {
          process.exitCode = code;
        });
    },
  );
}
