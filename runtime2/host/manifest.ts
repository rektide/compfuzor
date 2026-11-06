import { Schema } from "effect";
import { Binding, AbsolutePath } from "../core/binding.ts";
import { Membership } from "../discovery/catalog.ts";

/** Executable entries bind this data, never their own installation directory. */
export const HostManifest = Schema.Struct({
  version: Schema.Literal(2),
  publication: Schema.optional(Schema.Struct({ root: AbsolutePath, generation: Schema.String })),
  binding: Binding,
  modules: Schema.Array(Schema.Struct({ file: Schema.String, digest: Schema.String })),
  members: Schema.Array(Membership),
});
export type HostManifest = typeof HostManifest.Type;
export const Launcher = Schema.Struct({ node: AbsolutePath, entry: AbsolutePath });
export type Launcher = typeof Launcher.Type;
export const quote = (text: string) => `'${text.replaceAll("'", `'"'"'`)}'`;
