import { Effect, Schema } from "effect";
import { lstat, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Provider, AbsolutePath, within } from "../core/binding.ts";
import { decode, fault, io } from "../core/fault.ts";
import { SourceProvider } from "./source.ts";

export const sha512 = (data: string | Uint8Array) =>
  createHash("sha512").update(data).digest("hex");
export const ClosureFile = Schema.Struct({
  file: Schema.String,
  digest: Schema.String,
  mode: Schema.Number,
});
export const Baseline = Schema.Array(
  Schema.Struct({ file: AbsolutePath, digest: Schema.String }),
).check(Schema.isMinLength(1));
export const RetainedProvider = Schema.Struct({
  version: Schema.Literal(2),
  provider: Provider,
  node: AbsolutePath,
  entry: AbsolutePath,
  abi: Schema.Literal("runtime2/native-host-v2"),
  effect: Schema.Literal("4.0.0-rc.118"),
  guarantee: Schema.Literal("bundled-js/declared-assets/external-node-and-tools"),
  files: Schema.Array(ClosureFile),
  modules: Schema.Array(Schema.String),
  baseline: Baseline,
});
export type RetainedProvider = typeof RetainedProvider.Type;

export const verifyClosure = Effect.fn("provider.verifyClosure")(function* (
  descriptor: RetainedProvider,
) {
  for (const entry of descriptor.files) {
    const file = within(descriptor.provider.root, entry.file);
    const info = yield* io("provider", "stat-closure", () => lstat(file));
    if (!info.isFile() || (info.mode & 0o777) !== entry.mode)
      return yield* fault("provider", "closure-topology-or-mode", file);
    const bytes = yield* io("provider", "read-closure", () => readFile(file));
    if (sha512(bytes) !== entry.digest) return yield* fault("provider", "closure-changed", file);
  }
});

export const loadProvider = Effect.fn("provider.load")(function* (file: string) {
  const raw = yield* io(
    "provider",
    "read",
    async () => JSON.parse(await readFile(file, "utf8")) as unknown,
  );
  const descriptor = yield* decode(Schema.Union([RetainedProvider, SourceProvider]), raw);
  if (descriptor.guarantee === "bundled-js/declared-assets/external-node-and-tools")
    yield* verifyClosure(descriptor);
  return descriptor;
});
