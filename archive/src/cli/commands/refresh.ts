/**
 * `refresh` — the composed archive convergence operation for Ansible and
 * humans. Argument-value validation (update choice, depth, remotes JSON,
 * submodule refusal) intentionally stays in the library so the exact
 * diagnostics operators match on keep flowing through the failure boundary.
 */
import { Console, Effect, Option } from "effect";
import { Command, Flag } from "effect/cli";
import { runLibrary } from "../failure.ts";
import { destFlag, labelFlag, remotesFlag, repoFlag } from "../flags.ts";
import type { AnyCommand } from "../types.ts";
import { refreshArchive } from "../../repository/refresh.ts";
import type { RefreshResult } from "../../repository/refresh.ts";

export const refresh: AnyCommand = Command.make(
  "refresh",
  {
    dest: destFlag,
    repo: repoFlag,
    remotes: remotesFlag,
    label: labelFlag,
    remote: Flag.String("remote").pipe(
      Flag.withDefault("origin"),
      Flag.withDescription("Selected declared remote"),
    ),
    branch: Flag.String("branch").pipe(
      Flag.withDefault("HEAD"),
      Flag.withDescription("Branch or branch@remote; HEAD chooses main then master"),
    ),
    tag: Flag.optional(
      Flag.String("tag").pipe(
        Flag.withDescription(
          "Release tag on --remote; mutually exclusive with a non-HEAD --branch",
        ),
      ),
    ),
    update: Flag.String("update").pipe(
      Flag.withDefault("true"),
      Flag.withDescription("Fetch/reconcile: true or false"),
    ),
    "fetch-scope": Flag.optional(
      Flag.String("fetch-scope").pipe(
        Flag.withDescription(
          "all|selected; defaults to all for branches, selected for tags (tags require selected)",
        ),
      ),
    ),
    untrack: Flag.String("untrack").pipe(
      Flag.withDefault("none"),
      Flag.withDescription("Explicit tracking override: none|selected|all"),
    ),
    "no-save-displaced": Flag.Boolean("no-save-displaced").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Leave divergent bookmarks conflicted instead of saving and resolving"),
    ),
    depth: Flag.optional(
      Flag.String("depth").pipe(Flag.withDescription("Clone depth (only for new archives)")),
    ),
    submodules: Flag.Boolean("submodules").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Unsupported: fail rather than silently recurse"),
    ),
    json: Flag.Boolean("json").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Exactly one JSON line on stdout for Ansible"),
    ),
    "reconcile-remotes": Flag.Boolean("reconcile-remotes").pipe(
      Flag.withDefault(false),
      Flag.withDescription("Explicitly add/rewrite declared remotes before refresh"),
    ),
  },
  (input) =>
    runLibrary((signal) =>
      refreshArchive(
        {
          dest: input.dest,
          repo: input.repo,
          remotes: input.remotes,
          label: input.label,
          remote: input.remote,
          version: input.branch,
          tag: Option.getOrElse(input.tag, () => undefined),
          update: input.update,
          fetchScope: Option.getOrElse(input["fetch-scope"], () => undefined) as
            | "all"
            | "selected"
            | undefined,
          untrack: input.untrack as "none" | "selected" | "all",
          saveDisplaced: !input["no-save-displaced"],
          depth: Option.getOrElse(input.depth, () => undefined),
          submodules: input.submodules,
          reconcileRemotes: input["reconcile-remotes"],
        },
        { signal },
      ),
    ).pipe(Effect.flatMap((result) => render(result, input.json))),
).pipe(
  Command.withDescription(
    "Snapshot, preserve recovery tips, fetch, and reconcile the selected base and worktree.",
  ),
);

const render = (result: RefreshResult, json: boolean) => {
  if (json) return Console.log(JSON.stringify(result));
  const lines = [result.changed ? "Archive changed" : "Archive unchanged"];
  for (const notice of result.notices) {
    lines.push(
      notice.kind === "bookmark-created"
        ? `BOOKMARK CREATED  ${notice.name} -> ${notice.target}`
        : `REPO NOTICE ${notice.message}`,
    );
  }
  return Console.log(lines.join("\n"));
};
