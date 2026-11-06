import { Effect, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { NodeServices } from "@effect/platform-node";
import { fault } from "../core/fault.ts";
import { type Binding } from "../core/binding.ts";

export interface ProcessRequest {
  readonly tool: string;
  readonly args: readonly string[];
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly stdin?: string;
}
export interface ProcessResult {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Explicit tool and environment binding; Effect's scoped spawner owns cancellation. */
export const process = Effect.fn("execution.process")(
  function* (binding: Binding, request: ProcessRequest) {
    if (binding.execution.kind !== "local")
      return yield* fault(
        "process",
        "unsupported-execution",
        "Offline targets cannot execute host commands implicitly",
      );
    const executable = binding.execution.tools[request.tool];
    if (!executable) return yield* fault("process", "unbound-tool", request.tool);
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const handle = yield* spawner
      .spawn(
        ChildProcess.make(executable, [...request.args], {
          cwd: request.cwd ?? binding.execution.cwd,
          env: { ...binding.execution.env, ...request.env },
          extendEnv: false,
          stdin:
            request.stdin === undefined ? "ignore" : Stream.succeed(Buffer.from(request.stdin)),
        }),
      )
      .pipe(Effect.mapError((cause) => fault("process", "spawn", String(cause), "possible")));
    const [stdout, stderr, code] = yield* Effect.all(
      [
        handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
        handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
        handle.exitCode,
      ],
      { concurrency: "unbounded" },
    ).pipe(Effect.mapError((cause) => fault("process", "stream", String(cause), "possible")));
    return { stdout, stderr, code: Number(code) } satisfies ProcessResult;
  },
  Effect.scoped,
  Effect.provide(NodeServices.layer),
);

export const checkedProcess = Effect.fn("execution.checkedProcess")(function* (
  binding: Binding,
  request: ProcessRequest,
) {
  const result = yield* process(binding, request);
  if (result.code !== 0)
    return yield* fault(
      "process",
      "exit",
      `${request.tool} exited ${result.code}: ${result.stderr}`,
      "possible",
    );
  return result;
});
