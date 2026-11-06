import { Effect, Schema } from "effect";
import path from "node:path";
import { admitted, Invocation, program } from "../core/program.ts";
import { type Binding } from "../core/binding.ts";
import { activityProgram } from "../core/activity.ts";
import { cell } from "../core/workspace.ts";
import { fault } from "../core/fault.ts";
import { operations, ConfigResult } from "../config/operations.ts";
import { resource, text, concat, jsonObject, material, type Input } from "../config/resource.ts";
import { compile, compileConfigured, install, BuildResult } from "../builds/c.ts";
import { Artifact } from "../materials/artifact.ts";
import { pack, unpack } from "../materials/package.ts";
import { checkedProcess } from "../execution/process.ts";
import { receiverProgram, ReceiverOutcome } from "../receivers/delivery.ts";
import { snapshot } from "../files/snapshot.ts";
import { Catalog, type Membership } from "../discovery/catalog.ts";
import { blockProgram, quoteShell } from "../files/block.ts";

export const shellBlock = blockProgram({
  id: "shell/startup-block",
  validate: (candidate, binding) =>
    checkedProcess(binding, { tool: "sh", args: ["-n", candidate] }).pipe(Effect.asVoid),
});

export const ShellSettings = cell(
  "workshop/shell/settings",
  Schema.Struct({ greeting: Schema.String, cache: Schema.Boolean }),
);
export const ShellEffective = cell(
  "workshop/shell/effective",
  Schema.Struct({ greeting: Schema.String, cache: Schema.Boolean }),
);

export const status = activityProgram({
  id: "workshop/status",
  description: "Fresh output observation; repeated calls are separate Activity occurrences",
  request: Schema.Null,
  admission: Schema.String,
  result: Schema.Struct({ exists: Schema.Boolean, digest: Schema.String }),
  admit: (_, context) =>
    Effect.succeed(admitted(path.join(context.binding.target.root, "bin/hello"))),
  body: (file) => snapshot(file).pipe(Effect.map(({ exists, digest }) => ({ exists, digest }))),
});

const WorkshopResult = Schema.Struct({
  build: BuildResult,
  installed: Schema.Array(Artifact),
  package: Artifact,
  offline: Schema.Array(Artifact),
  output: Schema.String,
});
export const buildWorkshop = program({
  id: "workshop/build-and-package",
  description:
    "Native CONFIG → real C build → explicit product install → retained package → offline consumer",
  request: Schema.Struct({ message: Schema.String }),
  admission: Schema.Struct({ message: Schema.String }),
  result: WorkshopResult,
  admit: (request) =>
    Effect.succeed(
      admitted(request, {
        claims: [
          "construct-config",
          "compile",
          "install-selected-products",
          "offline-material-delivery",
        ],
      }),
    ),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      // Resources are constructed in native TS, not read from Ansible spec paths.
      const config = operations(
        resource({
          id: `workshop/${current.occurrence}/sources`,
          recipes: [
            {
              id: "source",
              output: "sources/hello.c",
              inputs: [
                text(
                  "native-source",
                  "#include <stdio.h>\nint main(void) { puts(MESSAGE); return 0; }\n",
                ),
              ],
              process: concat,
            },
            {
              id: "header",
              output: "sources/message.h",
              inputs: [text("message", `#define MESSAGE ${JSON.stringify(input.message)}\n`)],
              process: concat,
            },
          ],
        }),
      );
      const producer = yield* current.calls.admit(
        config,
        { recipes: [] },
        { label: "native-sources" },
      );
      const consumer = yield* current.calls.admit(compileConfigured, {
        config: producer.result,
        source: "source",
        header: "header",
        name: "hello",
        flags: ["-Wall", "-Wextra", "-Werror", "-O2"],
      });
      const assembled = yield* producer.execute;
      const header = assembled.artifacts.find((artifact) => artifact.name === "header")!;
      const build = yield* consumer.execute;
      const installed = yield* current.calls.invoke(install, {
        products: build.products,
        directory: "bin",
        representation: "copy",
      });
      const packaged = yield* current.calls.invoke(pack, {
        directory: "packages/hello",
        entries: [
          { artifact: build.products[0], destination: "usr/bin/hello" },
          { artifact: header, destination: "usr/share/hello/message.h" },
        ],
      });
      const offlineBinding: Binding = {
        ...current.binding,
        execution: { ...current.binding.execution, kind: "offline" },
        workload: null,
        target: { id: "offline/hello", root: path.join(current.binding.target.root, "offline") },
      };
      const offline = yield* current.calls.invoke(
        unpack,
        { manifest: packaged.manifest },
        { binding: offlineBinding },
      );
      // Produced tool capability is passed explicitly, never rediscovered from PATH.
      const runBinding: Binding = {
        ...current.binding,
        execution: {
          ...current.binding.execution,
          tools: { ...current.binding.execution.tools, hello: installed.installed[0].path },
        },
      };
      const run = yield* checkedProcess(runBinding, { tool: "hello", args: [] });
      return {
        build,
        installed: installed.installed,
        package: packaged.manifest,
        offline: offline.installed,
        output: run.stdout.trim(),
      };
    }),
});

export const shellHost = program({
  id: "workshop/shell-host",
  description:
    "Native paired shell CONFIG validation, result-fed cache and separate startup material",
  request: Schema.Struct({ failCache: Schema.Boolean }),
  admission: Schema.Struct({
    failCache: Schema.Boolean,
    greeting: Schema.String,
    cache: Schema.Boolean,
  }),
  result: Schema.Struct({
    config: ConfigResult,
    cache: Schema.NullOr(Artifact),
    startup: Artifact,
    freshShell: Schema.String,
  }),
  admit: (request, context) =>
    context.workspace.read(ShellEffective).pipe(
      Effect.map((settings) =>
        admitted(
          { ...request, ...settings.value },
          {
            claims: ["paired-config-publication", "separate-cache", "isolated-startup-file"],
          },
        ),
      ),
    ),
  body: (input) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      const validate = (candidate: string) =>
        checkedProcess(current.binding, { tool: "sh", args: ["-n", candidate] }).pipe(
          Effect.asVoid,
        );
      const hostConfig = operations(
        resource({
          id: `shell/${current.occurrence}/config`,
          recipes: [
            {
              id: "environment",
              output: "shell/env.sh",
              inputs: [
                text("settings", `GREETING=${quoteShell(input.greeting)}\nexport GREETING\n`),
              ],
              process: concat,
              validators: [validate],
            },
            {
              id: "interactive",
              output: "shell/rc.sh",
              inputs: [text("native", 'greet() { printf "%s\\n" "$GREETING"; }\n')],
              process: concat,
              validators: [validate],
            },
          ],
        }),
      );
      const config = yield* current.calls.invoke(hostConfig, { recipes: [] });
      if (input.failCache)
        return yield* fault(
          "shell",
          "cache-failed",
          "Injected cache failure after CONFIG committed",
          "committed",
          "CONFIG outputs remain. Rebuild cache explicitly; do not blindly replay installation.",
        );
      let cache: Artifact | null = null;
      if (input.cache) {
        const cacheConfig = operations(
          resource({
            id: `shell/${current.occurrence}/cache`,
            recipes: [
              {
                id: "cache",
                output: "shell/cache.sh",
                inputs: config.artifacts.map((artifact) => material(artifact.name, artifact)),
                process: concat,
                validators: [validate],
              },
            ],
          }),
        );
        cache = (yield* current.calls.invoke(cacheConfig, { recipes: [] })).artifacts[0];
      }
      const startup = yield* current.calls.invoke(shellBlock, {
        file: "isolated-home/profile",
        block: "workshop/shell",
        body: (cache ? [cache] : config.artifacts)
          .map((artifact) => `. ${quoteShell(artifact.path)}`)
          .join("\n"),
      });
      const fresh = yield* checkedProcess(current.binding, {
        tool: "sh",
        args: ["-c", '. "$1"; greet', "runtime2-shell", startup.artifact.path],
      });
      return { config, cache, startup: startup.artifact, freshShell: fresh.stdout.trim() };
    }),
});

export function receiverWorkshop(binding: Binding) {
  const receivers = ["alpha", "reject", "uncertain", "omega"].map((id) => ({
    id,
    binding: {
      ...binding,
      target: { id: `receiver/${id}`, root: path.join(binding.target.root, "receivers", id) },
    },
    slot: "inputs/producer.json",
    accepts: (offer: Artifact) =>
      offer.mediaType === "text/plain" || offer.mediaType === "application/json"
        ? Effect.void
        : Effect.fail(fault("receiver", "incompatible", offer.mediaType)),
    resource: (incoming: Input) =>
      resource({
        id: `receiver/${id}/settings`,
        recipes: [
          {
            id: "settings",
            output: "etc/settings.json",
            inputs: [text("defaults", JSON.stringify({ owner: id })), incoming],
            process: jsonObject,
          },
        ],
        ...(id === "reject"
          ? {
              validate: () =>
                Effect.fail(
                  fault(
                    "receiver",
                    "native-policy-reject",
                    "Receiver rejects candidate before commit",
                  ),
                ),
            }
          : {}),
      }),
    ...(id === "uncertain"
      ? {
          afterCommit: Effect.fail(
            fault(
              "receiver",
              "cleanup-failed",
              "Simulated post-commit cleanup failure",
              "committed",
            ),
          ),
        }
      : {}),
  }));
  const delivery = receiverProgram("workshop/receivers/deliver", receivers);
  const flow = program({
    id: "workshop/receiver-roundtrip",
    description:
      "Produce JSON then deliver to four independently bound receivers with different native outcomes",
    request: Schema.Struct({ policy: Schema.Literals(["continue-independent", "fail-fast"]) }),
    admission: Schema.Struct({ policy: Schema.Literals(["continue-independent", "fail-fast"]) }),
    result: Schema.Struct({ outcomes: Schema.Array(ReceiverOutcome), policy: Schema.String }),
    admit: (request) => Effect.succeed(admitted(request)),
    body: (input) =>
      Effect.gen(function* () {
        const current = yield* Invocation;
        const offerConfig = operations(
          resource({
            id: `producer/${current.occurrence}`,
            recipes: [
              {
                id: "offer",
                output: "producer/offer.json",
                inputs: [
                  text("native-records", JSON.stringify({ service: "runtime2", enabled: true })),
                ],
                process: jsonObject,
              },
            ],
          }),
        );
        const produced = yield* current.calls.invoke(offerConfig, { recipes: [] });
        return yield* current.calls.invoke(delivery, {
          offer: produced.artifacts[0],
          receivers: receivers.map((receiver) => receiver.id),
          policy: input.policy,
        });
      }),
  });
  return { flow, delivery };
}

export function workshopCatalog(binding: Binding) {
  const receiver = receiverWorkshop(binding);
  const catalog = new Catalog()
    .add(shellBlock)
    .add(status)
    .add(buildWorkshop)
    .add(shellHost)
    .add(compile)
    .add(compileConfigured)
    .add(install)
    .add(pack)
    .add(unpack)
    .add(receiver.flow)
    .add(receiver.delivery);
  const members: Membership[] = [
    {
      id: "workshop.status.before",
      operation: status.id,
      input: null,
      collection: "verify",
      route: ["workshop", "before"],
      rank: 0,
      automatic: false,
    },
    {
      id: "workshop.build",
      operation: buildWorkshop.id,
      input: { message: "Hello from native runtime2" },
      collection: "install",
      route: ["workshop", "build"],
      rank: 10,
      automatic: false,
    },
    {
      id: "workshop.shell",
      operation: shellHost.id,
      input: { failCache: false },
      collection: "install",
      route: ["workshop", "shell"],
      rank: 20,
      automatic: false,
    },
    {
      id: "workshop.receivers",
      operation: receiver.flow.id,
      input: { policy: "continue-independent" },
      collection: "deliver",
      route: ["workshop", "receivers"],
      rank: 10,
      automatic: false,
    },
    {
      id: "workshop.status.after",
      operation: status.id,
      input: null,
      collection: "verify",
      route: ["workshop", "after"],
      rank: 100,
      automatic: false,
    },
  ];
  return { catalog, members, receiver };
}
