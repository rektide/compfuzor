#!/usr/bin/env node
import { Effect, Schema } from "effect";
import { NodeRuntime } from "@effect/platform-node";
import { WorkflowEngine } from "effect/workflow";
import { realpath, mkdtemp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Binding } from "../core/binding.ts";
import { fault, io, decode } from "../core/fault.ts";
import { openSession, readHistory, type Session } from "../core/session.ts";
import {
  ShellSettings,
  ShellEffective,
  workshopCatalog,
  buildWorkshop,
  shellHost,
  status,
} from "../examples/workshop.ts";
import { bootstrapSource, loadSourceProvider } from "../provider/source.ts";
import { publish, loadPublication } from "../discovery/publication.ts";
import { select, admitCollection, executeCollection } from "../discovery/catalog.ts";
import { loadExtension } from "../discovery/modules.ts";
import { inspectCandidate, listCandidates } from "../config/recovery.ts";

const source = fileURLToPath(new URL("../", import.meta.url));
const print = (value: unknown) => Effect.sync(() => console.log(JSON.stringify(value, null, 2)));

export const withSession = <A>(
  binding: Binding,
  run: (session: Session) => Effect.Effect<A, import("../core/fault.ts").Fault>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const session = yield* openSession({
        binding,
        journal: path.join(binding.target.root, ".runtime2/history.jsonl"),
        init: [
          {
            id: "shell/observe",
            stage: "observe",
            order: 0,
            run: (workspace) =>
              workspace
                .observe(ShellSettings, { greeting: "native shell", cache: true })
                .pipe(Effect.asVoid),
          },
          {
            id: "shell/site-adjust",
            stage: "adjust",
            order: 0,
            run: (workspace, writer) =>
              workspace
                .set(
                  ShellSettings,
                  { greeting: "Hello from collaboratively selected runtime2", cache: true },
                  writer,
                  "site override",
                )
                .pipe(Effect.asVoid),
          },
          {
            id: "shell/resolve",
            stage: "resolve",
            order: 0,
            run: (workspace, writer) =>
              workspace.read(ShellSettings).pipe(
                Effect.flatMap((settings) =>
                  workspace.set(ShellEffective, settings.value, writer, "effective shell view"),
                ),
                Effect.asVoid,
              ),
          },
        ],
      });
      const result = yield* run(session);
      if (session.reportingFailures.length)
        yield* print({
          reportingFailures: session.reportingFailures,
          warning: "Effects are NOT retried",
        });
      return result;
    }),
  ).pipe(Effect.provide(WorkflowEngine.layerMemory));

export const main = Effect.fn("runtime2.cli")(function* (argv: readonly string[]) {
  const args = [...argv];
  const option = (name: string): string | undefined => {
    const at = args.indexOf(name);
    if (at < 0) return undefined;
    const value = args[at + 1];
    if (!value || value.startsWith("--")) throw fault("cli", "missing-option", name);
    args.splice(at, 2);
    return value;
  };
  const providerPath = option("--provider");
  const targetOption = option("--target");
  const publicationOption = option("--publication");
  const nodeOption = option("--node");
  const ccOption = option("--cc");
  const dependenciesOption = option("--dependencies");
  const modules: string[] = [];
  while (args.includes("--module")) modules.push(option("--module")!);
  const command = args.shift() ?? "help";
  if (command === "help")
    return yield* print({
      commands: [
        "demo [--target ROOT]",
        "catalog --target ROOT",
        "publish --target ROOT [--publication ROOT]",
        "plan COLLECTION --target ROOT",
        "run COLLECTION --target ROOT",
        "invoke OPERATION JSON --target ROOT",
        "history --target ROOT",
        "candidates [DIRECTORY] --target ROOT",
        "bootstrap DESTINATION [--node PATH]",
      ],
      notes:
        "Source profile; no live deployment, implicit activation or crash resume. Run only against explicit disposable roots.",
    });
  if (command === "bootstrap") {
    const destination = args.shift();
    if (!destination) return yield* fault("cli", "missing-destination", "bootstrap DESTINATION");
    const dependencies =
      dependenciesOption ??
      (yield* io("provider", "select-dependencies", async () => {
        try {
          return await realpath(path.join(source, "node_modules"));
        } catch (cause) {
          if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
          return await realpath(path.join(source, "../node_modules"));
        }
      }));
    return yield* print(
      yield* bootstrapSource({
        source,
        destination: path.resolve(destination),
        node: nodeOption ?? process.execPath,
        dependencies,
      }),
    );
  }
  const target = targetOption
    ? path.resolve(targetOption)
    : command === "demo"
      ? yield* io("cli", "demo-root", () => mkdtemp("/tmp/opencode/runtime2-demo-"))
      : undefined;
  if (!target)
    return yield* fault(
      "cli",
      "explicit-target-required",
      "Supply --target ROOT; provider location never selects a workload",
    );
  const provider = providerPath
    ? (yield* loadSourceProvider(providerPath)).provider
    : {
        id: "runtime2/editable-source",
        revision: "editable/unretained",
        root: source,
        protocol: "runtime2/source-v1" as const,
        resources: { node: process.execPath, effect: fileURLToPath(import.meta.resolve("effect")) },
      };
  const binding: Binding = {
    provider,
    workload: null,
    target: { id: `explicit:${target}`, root: target },
    execution: {
      kind: "local",
      cwd: target,
      tools: { node: nodeOption ?? process.execPath, cc: ccOption ?? "/usr/bin/cc", sh: "/bin/sh" },
      env: { PATH: "/usr/bin:/bin", HOME: target, LANG: "C.UTF-8" },
    },
  };
  const publication = publicationOption ?? path.join(target, ".runtime2/publication");
  const { catalog, members, receiver } = workshopCatalog(binding);
  const extensions = yield* Effect.forEach(modules, (file) =>
    loadExtension(file, { catalog, binding }),
  );
  const allMembers = [...members, ...extensions.flatMap((extension) => extension.members)];
  const verifyModules = Effect.forEach(extensions, (extension) => extension.verify).pipe(
    Effect.asVoid,
  );
  if (command === "catalog")
    return yield* print({
      provider,
      target: binding.target,
      definitions: catalog.list(),
      members: allMembers,
      modules: extensions.map((extension) => extension.observation),
    });
  if (command === "publish") return yield* print(yield* publish(publication, binding, allMembers));
  if (command === "candidates") {
    const selected = args.shift();
    return yield* print(
      selected
        ? yield* inspectCandidate(path.resolve(selected))
        : yield* listCandidates(path.join(target, ".runtime2/candidates")),
    );
  }
  if (command === "history")
    return yield* print(
      yield* io("history", "read", () => readHistory(path.join(target, ".runtime2/history.jsonl"))),
    );
  if (command === "demo") {
    yield* io("cli", "target", () => mkdir(target, { recursive: true }));
    const result = yield* withSession(binding, (session) =>
      Effect.gen(function* () {
        const before = yield* session.invoke(status, null, { label: "status-before" });
        const build = yield* session.invoke(buildWorkshop, {
          message: "Hello from native runtime2",
        });
        const shell = yield* session.invoke(shellHost, { failCache: false });
        const receivers = yield* session.invoke(receiver.flow, { policy: "continue-independent" });
        const after = yield* session.invoke(status, null, { label: "status-after" });
        yield* io("cli", "demo-trace", () =>
          writeFile(
            path.join(target, ".runtime2/trace.json"),
            `${JSON.stringify(session.events, null, 2)}\n`,
          ),
        );
        return {
          target,
          before,
          output: build.output,
          installed: build.installed,
          package: build.package,
          offline: build.offline,
          shell: {
            outputs: shell.config.artifacts,
            startup: shell.startup,
            freshShell: shell.freshShell,
          },
          receivers,
          after,
          traceEvents: session.events.length,
        };
      }),
    );
    yield* publish(publication, binding, allMembers);
    return yield* print(result);
  }
  if (command === "invoke") {
    const operation = args.shift();
    if (!operation) return yield* fault("cli", "missing-operation", "invoke OPERATION JSON");
    const raw = yield* io(
      "cli",
      "json-request",
      async () => JSON.parse(args.shift() ?? "null") as unknown,
    );
    return yield* withSession(binding, (session) =>
      verifyModules.pipe(Effect.andThen(catalog.admit(session, operation, raw))).pipe(
        Effect.flatMap((ticket) => ticket.execute),
        Effect.flatMap(print),
      ),
    );
  }
  if (command === "plan" || command === "run") {
    const collection = args.shift();
    if (!collection) return yield* fault("cli", "missing-collection", command);
    const route = args.shift()?.split("/").filter(Boolean) ?? [];
    const loaded = yield* loadPublication(publication);
    // Publication has its own explicit binding; CLI must not silently redirect it.
    if (
      loaded.binding.target.root !== target ||
      loaded.binding.provider.id !== binding.provider.id ||
      loaded.binding.provider.revision !== binding.provider.revision ||
      loaded.binding.provider.root !== binding.provider.root
    )
      return yield* fault("cli", "publication-binding-mismatch", loaded.physical);
    const chosen = select(loaded.members, collection, route);
    return yield* withSession(loaded.binding, (session) =>
      Effect.gen(function* () {
        const tickets = yield* admitCollection(catalog, session, chosen, loaded.binding);
        if (command === "plan")
          return yield* print({
            generation: loaded.generation,
            physical: loaded.physical,
            selected: chosen,
            admissions: tickets.map((ticket) => ticket.description),
            precision: "known-frontier-only; native bodies may open later frontiers",
          });
        yield* verifyModules;
        return yield* print(yield* executeCollection(tickets, "fail-fast"));
      }),
    );
  }
  // Schema reports the unknown command at the public boundary.
  return yield* decode(
    Schema.Literals([
      "demo",
      "catalog",
      "publish",
      "history",
      "invoke",
      "plan",
      "run",
      "bootstrap",
      "help",
      "candidates",
    ]),
    command,
  ).pipe(Effect.asVoid);
});

if (process.argv[1]) {
  void realpath(process.argv[1]).then((entry) => {
    if (pathToFileURL(entry).href === import.meta.url)
      NodeRuntime.runMain(main(process.argv.slice(2)));
  });
}
