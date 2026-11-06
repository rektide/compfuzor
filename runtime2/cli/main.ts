#!/usr/bin/env node
import { Effect } from "effect";
import { NodeRuntime } from "@effect/platform-node";
import { realpath, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Binding } from "../core/binding.ts";
import { fault, io, decode } from "../core/fault.ts";
import { readHistory } from "../core/session.ts";
import { bootstrapSource, loadSourceProvider } from "../provider/source.ts";
import { publish, loadPublication } from "../discovery/publication.ts";
import { select, admitCollection, executeCollection } from "../discovery/catalog.ts";
import { loadExtension } from "../discovery/modules.ts";
import { inspectCandidate, listCandidates } from "../config/recovery.ts";
import { assembleHost } from "../host/assembly.ts";
import { type Extension } from "../host/contract.ts";
import { HostManifest } from "../host/manifest.ts";
export { withSession } from "../host/session.ts";

const source = fileURLToPath(new URL("../", import.meta.url));
const print = (value: unknown) => Effect.sync(() => console.log(JSON.stringify(value, null, 2)));
export interface BuiltinModule {
  readonly extension: Extension;
  readonly digest: string;
}

export const main = Effect.fn("runtime2.cli")(function* (
  argv: readonly string[],
  builtins: Readonly<Record<string, BuiltinModule>> = {},
) {
  const args = [...argv];
  const option = (name: string): string | undefined => {
    const at = args.indexOf(name);
    if (at < 0) return undefined;
    const value = args[at + 1];
    if (!value || value.startsWith("--")) throw fault("cli", "missing-option", name);
    args.splice(at, 2);
    return value;
  };
  const hostPath = option("--host");
  const providerPath = option("--provider");
  const targetOption = option("--target");
  const workloadOption = option("--workload");
  const workloadId = option("--workload-id");
  const publicationOption = option("--publication");
  const nodeOption = option("--node");
  const ccOption = option("--cc");
  const dependenciesOption = option("--dependencies");
  const modules: string[] = [];
  const tools: Record<string, string> = {};
  while (args.includes("--tool")) {
    const value = option("--tool")!;
    const at = value.indexOf("=");
    if (at <= 0 || !path.isAbsolute(value.slice(at + 1)))
      return yield* fault("cli", "invalid-tool", value);
    tools[value.slice(0, at)] = value.slice(at + 1);
  }
  while (args.includes("--module")) modules.push(option("--module")!);
  const command = args.shift() ?? "help";
  if (command === "help")
    return yield* print({
      commands: [
        "catalog --target ROOT [--module FILE]",
        "publish --target ROOT --module FILE",
        "invoke OPERATION JSON --target ROOT --module FILE",
        "plan COLLECTION [route/prefix] --host FILE",
        "run COLLECTION [route/prefix] --host FILE",
        "member ID --host FILE",
        "history --target ROOT",
        "candidates [DIRECTORY] --target ROOT",
        "bootstrap DESTINATION",
      ],
      notes:
        "Empty native host. Explicit modules and bindings; no default workshop, live activation or crash replay.",
    });
  if (command === "bootstrap") {
    const destination = args.shift();
    if (!destination) return yield* fault("cli", "missing-destination", "bootstrap DESTINATION");
    const dependencies =
      dependenciesOption ??
      (yield* io("provider", "dependencies", () => realpath(path.join(source, "../node_modules"))));
    return yield* print(
      yield* bootstrapSource({
        source,
        destination: path.resolve(destination),
        node: nodeOption ?? process.execPath,
        dependencies,
      }),
    );
  }
  const manifest = hostPath
    ? yield* io(
        "host",
        "read",
        async () => JSON.parse(await readFile(hostPath, "utf8")) as unknown,
      ).pipe(Effect.flatMap((raw) => decode(HostManifest, raw)))
    : undefined;
  if (
    manifest &&
    (targetOption ||
      workloadOption ||
      workloadId ||
      Object.keys(tools).length ||
      modules.length ||
      ccOption ||
      nodeOption ||
      providerPath)
  )
    return yield* fault("cli", "bound-host-override", hostPath!);
  const target =
    manifest?.binding.target.root ?? (targetOption ? path.resolve(targetOption) : undefined);
  if (!target)
    return yield* fault(
      "cli",
      "explicit-target-required",
      "Supply --target ROOT or --host FILE; implementation paths never choose workloads",
    );
  const provider =
    manifest?.binding.provider ??
    (providerPath
      ? (yield* loadSourceProvider(providerPath)).provider
      : {
          id: "runtime2/editable-source",
          revision: "editable/unretained",
          root: source,
          protocol: "runtime2/source-v1" as const,
          resources: { node: process.execPath },
        });
  const binding: Binding = manifest?.binding ?? {
    provider,
    workload: workloadOption
      ? { id: workloadId ?? path.resolve(workloadOption), root: path.resolve(workloadOption) }
      : null,
    target: { id: `explicit:${target}`, root: target },
    execution: {
      kind: "local",
      cwd: target,
      tools: {
        node: nodeOption ?? process.execPath,
        cc: ccOption ?? "/usr/bin/cc",
        sh: "/bin/sh",
        ...tools,
      },
      env: { PATH: "/usr/bin:/bin", HOME: target, LANG: "C.UTF-8" },
    },
  };
  const requested = manifest?.modules ?? modules.map((file) => ({ file, digest: "" }));
  const loaded = yield* Effect.forEach(requested, (reference) =>
    Effect.gen(function* () {
      if (reference.file.startsWith("native:")) {
        const builtin = builtins[reference.file];
        if (!builtin || (reference.digest && reference.digest !== builtin.digest))
          return yield* fault("module", "unavailable-builtin", reference.file);
        return {
          extension: builtin.extension,
          reference: { file: reference.file, digest: builtin.digest },
          verify: Effect.void,
        };
      }
      const module = yield* loadExtension(reference.file);
      if (reference.digest && module.observation.digest !== reference.digest)
        return yield* fault("module", "changed-entry", reference.file);
      return {
        extension: module.extension,
        reference: { file: module.observation.path, digest: module.observation.digest },
        verify: module.verify,
      };
    }),
  );
  const host = yield* assembleHost(
    binding,
    loaded.map((module) => module.extension),
  );
  const verify = Effect.forEach(loaded, (module) => module.verify).pipe(Effect.asVoid);
  const publication = publicationOption ?? path.join(target, ".runtime2/publication");
  if (command === "catalog")
    return yield* print({
      provider,
      target: binding.target,
      definitions: host.catalog.list(),
      members: host.members,
      modules: loaded.map((module) => module.reference),
    });
  if (command === "publish")
    return yield* print(
      yield* publish(publication, binding, host.members, {
        launcher: { node: process.execPath, entry: fileURLToPath(import.meta.url) },
        modules: loaded.map((module) => module.reference),
      }),
    );
  if (command === "candidates")
    return yield* print(
      args[0]
        ? yield* inspectCandidate(path.resolve(args[0]))
        : yield* listCandidates(path.join(target, ".runtime2/candidates")),
    );
  if (command === "history")
    return yield* print(
      yield* io("history", "read", () => readHistory(path.join(target, ".runtime2/history.jsonl"))),
    );
  if (command !== "plan") yield* io("cli", "target", () => mkdir(target, { recursive: true }));
  return yield* host.withSession(
    (session) =>
      Effect.gen(function* () {
        yield* verify;
        if (command === "invoke") {
          const operation = args.shift();
          if (!operation) return yield* fault("cli", "missing-operation", command);
          const input = yield* io(
            "cli",
            "json",
            async () => JSON.parse(args.shift() ?? "null") as unknown,
          );
          return yield* print(
            yield* (yield* host.catalog.admit(session, operation, input)).execute,
          );
        }
        if (command === "plan" || command === "run" || command === "member") {
          const name = args.shift();
          if (!name) return yield* fault("cli", "missing-selection", command);
          const members = manifest?.members ?? (yield* loadPublication(publication)).members;
          const chosen =
            command === "member"
              ? members.filter((item) => item.id === name)
              : select(members, name, args.shift()?.split("/").filter(Boolean) ?? []);
          if (!chosen.length) return yield* fault("cli", "empty-selection", name);
          const tickets = yield* admitCollection(host.catalog, session, chosen, binding);
          if (command === "plan")
            return yield* print({
              selected: chosen,
              admissions: tickets.map((ticket) => ticket.description),
              precision: "known-frontier-only; native bodies can discover later workloads",
            });
          return yield* print(yield* executeCollection(tickets, "fail-fast"));
        }
        return yield* fault("cli", "unknown-command", command);
      }),
    path.join(target, ".runtime2/history.jsonl"),
  );
});

if (process.argv[1])
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(
        Effect.scoped(main(process.argv.slice(2))).pipe(
          Effect.tapError((error) => Effect.sync(() => console.error(error))),
        ),
      );
  });
