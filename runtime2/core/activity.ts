import { Context, Effect, Schedule } from "effect";
import { Activity } from "effect/workflow";
import { Fault } from "./fault.ts";
import { program, Invocation, type Program } from "./program.ts";

/** Activity has no payload API in rc.118. Its input service is provided by the
 * enclosing occurrence Workflow, never by a once-registered handler Layer. */
export function activityProgram<I, A, O>(
  options: Parameters<typeof program<I, A, O>>[0],
): Program<I, A, O> & {
  readonly activity: Activity.Activity<
    Program<I, A, O>["result"],
    typeof Fault,
    { readonly input: A } | Invocation
  >;
} {
  const Request = Context.Service<{ readonly input: A }>(`${options.id}/ActivityInput`);
  const activity = Activity.make({
    name: options.id,
    success: options.result,
    error: Fault,
    interruptRetryPolicy: Schedule.recurs(0),
    execute: Effect.gen(function* () {
      const { input } = yield* Request;
      return yield* options.body(input);
    }),
  });
  const definition = program({
    ...options,
    body: (input) => activity.pipe(Effect.provideService(Request, { input })),
  });
  return { ...definition, activity };
}
