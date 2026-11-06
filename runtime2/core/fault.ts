import { Effect, Schema } from "effect";

/** An execution boundary error. Domain results retain their richer native types. */
export class Fault extends Schema.TaggedError<Fault>()("Runtime2Fault", {
  domain: Schema.String,
  code: Schema.String,
  message: Schema.String,
  effects: Schema.Literals(["none", "possible", "partial", "committed"]),
  recovery: Schema.String,
}) {}

export const fault = (
  domain: string,
  code: string,
  message: string,
  effects: Fault["effects"] = "none",
  recovery = "Inspect the named domain state before retrying.",
): Fault => new Fault({ domain, code, message, effects, recovery });

export const io = <A>(
  domain: string,
  code: string,
  run: () => Promise<A>,
): Effect.Effect<A, Fault> =>
  Effect.tryPromise({
    try: run,
    catch: (cause) =>
      cause instanceof Fault ? cause : fault(domain, code, String(cause), "possible"),
  });

export const decode = <A>(schema: Schema.Codec<A>, input: unknown): Effect.Effect<A, Fault> =>
  Schema.decodeUnknownEffect(schema)(input).pipe(
    Effect.mapError((cause) => fault("boundary", "invalid-data", String(cause))),
  );
