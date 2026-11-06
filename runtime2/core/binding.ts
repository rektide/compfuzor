import { Schema } from "effect";
import path from "node:path";
import { fault } from "./fault.ts";

export const Provider = Schema.Struct({
  id: Schema.String,
  revision: Schema.String,
  root: Schema.String,
  protocol: Schema.Literal("runtime2/source-v1"),
  resources: Schema.Record(Schema.String, Schema.String),
});
export type Provider = typeof Provider.Type;

export const Binding = Schema.Struct({
  provider: Provider,
  execution: Schema.Struct({
    kind: Schema.Literals(["local", "offline"]),
    cwd: Schema.String,
    tools: Schema.Record(Schema.String, Schema.String),
    env: Schema.Record(Schema.String, Schema.String),
  }),
  workload: Schema.NullOr(Schema.Struct({ id: Schema.String, root: Schema.String })),
  target: Schema.Struct({ id: Schema.String, root: Schema.String }),
});
export type Binding = typeof Binding.Type;

/** Lexical address policy, NOT a privilege or symlink sandbox. */
export function within(root: string, relative: string): string {
  const base = path.resolve(root);
  const resolved = path.resolve(base, relative);
  const tail = path.relative(base, resolved);
  if (!tail || tail === ".." || tail.startsWith(`..${path.sep}`) || path.isAbsolute(tail)) {
    throw fault("binding", "outside-target", `Not a child of ${base}: ${relative}`);
  }
  return resolved;
}
