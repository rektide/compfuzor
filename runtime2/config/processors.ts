import { Effect } from "effect";
import { checkedProcess } from "../execution/process.ts";
import { type Processor, type Validator } from "./resource.ts";

/** Trusted external adapter with explicit bound executable, cwd and environment.
 * Input is data on stdin, never ambient shell expansion or implicit ENV sourcing. */
export const external =
  (tool: string, args: readonly string[]): Processor =>
  ({ binding, inputs }) =>
    checkedProcess(binding, {
      tool,
      args,
      stdin: inputs.map((input) => input.text).join("\n"),
    }).pipe(Effect.map((result) => result.stdout));

export const commandValidator =
  (tool: string, args: (candidate: string) => readonly string[]): Validator =>
  (candidate, { binding }) =>
    checkedProcess(binding, { tool, args: args(candidate) }).pipe(Effect.asVoid);

export const transform =
  (first: Processor, next: (content: string) => string): Processor =>
  (context) =>
    first(context).pipe(Effect.map(next));
