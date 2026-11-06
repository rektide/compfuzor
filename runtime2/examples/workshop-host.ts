import { Effect, Schema } from "effect";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { type Binding } from "../core/binding.ts";
import { type Session } from "../core/session.ts";
import { program, admitted, Invocation } from "../core/program.ts";
import { io } from "../core/fault.ts";
import { type Initializer } from "../core/workspace.ts";
import { type Extension, runtimeIdentity } from "../host/contract.ts";
import { assembleHost } from "../host/assembly.ts";
import {
  ShellSettings,
  ShellEffective,
  workshopCatalog,
  buildWorkshop,
  shellHost,
  status,
} from "./workshop.ts";

const init: readonly Initializer[] = [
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
];

export const extension: Extension = {
  id: "example/workshop",
  runtime: runtimeIdentity,
  requires: ["native-program/v2", "config-candidates/v1", "material-package/v1"],
  register: ({ catalog, binding }) =>
    Effect.sync(() => {
      const { members, receiver } = workshopCatalog(binding, catalog);
      catalog.add(
        program({
          id: "workshop/demo",
          description: "All isolated workshop demonstrations",
          request: Schema.Null,
          admission: Schema.Null,
          result: Schema.Json,
          admit: (request) => Effect.succeed(admitted(request)),
          body: () =>
            Effect.gen(function* () {
              const { calls, binding: selected } = yield* Invocation;
              const before = yield* calls.invoke(status, null);
              const built = yield* calls.invoke(buildWorkshop, {
                message: "Hello from native runtime2",
              });
              const shell = yield* calls.invoke(shellHost, { failCache: false });
              const receivers = yield* calls.invoke(receiver.flow, {
                policy: "continue-independent",
              });
              const after = yield* calls.invoke(status, null);
              const result = {
                target: selected.target.root,
                before,
                output: built.output,
                installed: built.installed,
                package: built.package,
                offline: built.offline,
                shell: {
                  outputs: shell.config.artifacts,
                  startup: shell.startup,
                  freshShell: shell.freshShell,
                },
                receivers,
                after,
              };
              yield* io("workshop", "retain-demo", () =>
                writeFile(
                  path.join(selected.target.root, ".runtime2/demo.json"),
                  `${JSON.stringify(result, null, 2)}\n`,
                ),
              );
              return result;
            }),
        }),
      );
      return { members, init };
    }),
};

/** Example-owned convenience host, not a kernel requirement. */
export const withSession = <A, E, R>(
  binding: Binding,
  run: (session: Session) => Effect.Effect<A, E, R>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const host = yield* assembleHost(binding, [extension]);
      return yield* host.withSession(
        run,
        path.join(binding.target.root, ".runtime2/history.jsonl"),
      );
    }),
  );
