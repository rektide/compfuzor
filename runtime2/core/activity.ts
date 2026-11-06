import { Context, Effect, Schedule } from "effect";
import { Activity } from "effect/workflow";
import { Fault } from "./fault.ts";
import { program, Invocation, type Program, type ProgramOptions } from "./program.ts";

/** Activity has no payload API in rc.118. Its input service is provided by the
 * enclosing occurrence Workflow, never by a once-registered handler Layer. */
export function activityProgram<I, A, O, E = Fault, R = never>(
  options: ProgramOptions<I, A, O, E, R>,
): Program<I, A, O, E, R> & {
  readonly activity: Activity.Activity<
    Program<I, A, O>["result"],
    import("effect").Schema.Codec<E | Fault>,
    { readonly input: A } | Invocation | R
  >;
} {
  const Request = Context.Service<{ readonly input: A }>(`${options.id}/ActivityInput`);
  const base = program(options);
  const activity = Activity.make({
    name: options.id,
    success: options.result,
    error: base.error,
    interruptRetryPolicy: Schedule.recurs(0),
    execute: Effect.gen(function* () {
      const { input } = yield* Request;
      return yield* options.body(input);
    }),
  });
  const definition = program({
    ...options,
    implementation: base.implementation,
    body: (input) => activity.pipe(Effect.provideService(Request, { input })),
  });
  return { ...definition, activity };
}
