import { Context, Effect, Schedule } from "effect";
import { Activity } from "effect/workflow";
import { Fault } from "./fault.ts";
import { program, type ProgramOptions } from "./program.ts";

/** Activity has no payload API in rc.118. Its input service is provided by the
 * enclosing occurrence Workflow, never by a once-registered handler Layer. */
export function activityProgram<I, A, O, E = Fault, R = never, AR = never>(
  options: ProgramOptions<I, A, O, E, R, AR>,
) {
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
