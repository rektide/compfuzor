import { Schema } from "effect";
import path from "node:path";
import { fault } from "./fault.ts";

export const AbsolutePath = Schema.String.check(
  Schema.makeFilter<string>((value) => path.isAbsolute(value) || "Expected an absolute path"),
);

export const Provider = Schema.Struct({
  id: Schema.String,
  revision: Schema.String,
  root: AbsolutePath,
  protocol: Schema.Literal("runtime2/source-v1"),
  resources: Schema.Record(Schema.String, Schema.String),
});
export type Provider = typeof Provider.Type;

export const Binding = Schema.Struct({
  provider: Provider,
  execution: Schema.Struct({
    kind: Schema.Literal("local"),
    cwd: AbsolutePath,
    tools: Schema.Record(Schema.String, AbsolutePath),
    env: Schema.Record(Schema.String, Schema.String),
  }),
  workload: Schema.NullOr(Schema.Struct({ id: Schema.String, root: AbsolutePath })),
  // Default filesystem address space; richer domain targets are typed services.
  // It describes material location, never execution or live-manager authority.
  target: Schema.Struct({ id: Schema.String, root: AbsolutePath }),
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
