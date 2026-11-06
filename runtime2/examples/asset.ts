import { Effect, Schema } from "effect";
import { readFile } from "node:fs/promises";
import { program, admitted } from "../core/program.ts";
import { io } from "../core/fault.ts";
import { snapshot, Snapshot, verifySnapshot } from "../files/snapshot.ts";
import { type Extension, runtimeIdentity } from "../host/contract.ts";

export const readNotice = program({
  id: "asset/read-notice",
  description: "Consume a declared provider resource, not an implementation-relative file",
  request: Schema.Null,
  admission: Snapshot,
  result: Schema.String,
  admit: (_, context) =>
    snapshot(context.binding.provider.resources.notice).pipe(
      Effect.map((observed) => admitted(observed, { verify: verifySnapshot(observed) })),
    ),
  body: (observed) => io("asset", "read", () => readFile(observed.path, "utf8")),
});
export const extension: Extension = {
  id: "example/asset",
  runtime: runtimeIdentity,
  requires: ["native-program/v2"],
  resources: ["notice"],
  register: ({ catalog }) =>
    Effect.sync(() => {
      catalog.add(readNotice);
      return {
        members: [
          {
            id: "asset.notice",
            operation: readNotice.id,
            input: null,
            collection: "inspect",
            route: ["asset"],
            rank: 0,
            automatic: false,
          },
        ],
      };
    }),
};
