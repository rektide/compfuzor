import { Effect, Schema } from "effect";
import { readFile } from "node:fs/promises";
import { admitted, Invocation, program, offers, protocol } from "../core/program.ts";
import { io } from "../core/fault.ts";
import { within } from "../core/binding.ts";
import { type Extension } from "../discovery/modules.ts";
import { runtimeIdentity } from "../host/contract.ts";

export const LineInventory = protocol<{ readonly count: (text: string) => number }>(
  "example/line-inventory/v1",
);
const count = (text: string) => text.split("\n").filter((line) => line.length > 0).length;
export const lines = program({
  id: "extra/inventory/lines",
  description:
    "An independently loaded native domain with its own typed protocol; no kernel kind registration",
  request: Schema.Struct({ file: Schema.String }),
  admission: Schema.String,
  result: Schema.Struct({ lines: Schema.Number, target: Schema.String }),
  protocols: offers([[LineInventory, { count }]]),
  admit: (request, context) =>
    Effect.succeed(
      admitted(within(context.binding.target.root, request.file), {
        claims: ["read-one-selected-file"],
        conditions: [
          { id: "contents", state: "deferred", description: "Fresh observation at execution" },
        ],
      }),
    ),
  body: (file) =>
    Effect.gen(function* () {
      const current = yield* Invocation;
      const content = yield* io("line-inventory", "read", () => readFile(file, "utf8"));
      return { lines: count(content), target: current.binding.target.id };
    }),
});
export const extension: Extension = {
  id: "example/line-inventory",
  runtime: runtimeIdentity,
  requires: ["native-program/v2"],
  register: ({ catalog }) =>
    Effect.sync(() => {
      catalog.add(lines);
      return {
        members: [
          {
            id: "extra.lines",
            operation: lines.id,
            input: { file: "sources/hello.c" },
            collection: "inspect",
            route: ["extra", "lines"],
            rank: 10,
            automatic: false,
          },
        ],
      };
    }),
};
