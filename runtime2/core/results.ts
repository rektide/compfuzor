import { Schema } from "effect";

export const ResultAddress = Schema.Struct({
  run: Schema.String,
  occurrence: Schema.String,
  definition: Schema.String,
});
/** Data-only address. A phantom preserves producer result types in native code;
 * resolving always validates the consumer's expected result codec too. */
export type ResultRef<A> = typeof ResultAddress.Type & { readonly _result?: A };
export const resultRefSchema = <A>(): Schema.Codec<ResultRef<A>> => ResultAddress;
