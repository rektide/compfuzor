import { declaredRemotes } from "./remotes.ts";

export type TagSelection = { kind: "tag"; name: string; remote: string; url: string };
export type SelectionOptions = {
  repo: string;
  remotes: string;
  remote?: string;
  version?: string;
  tag?: string;
  fetchScope?: "all" | "selected";
  untrack?: "none" | "selected" | "all";
};

/** GIT_VERSION is deliberately not a tag parser, and tag names do not split @. */
export function tagSelection(options: SelectionOptions): TagSelection | undefined {
  if (options.tag === undefined) return undefined;
  if (options.version !== undefined && options.version !== "HEAD") {
    throw new Error(
      "GIT_TAG/--tag and non-default GIT_VERSION/--branch are mutually exclusive; remove one",
    );
  }
  if (options.tag.length === 0) throw new Error("GIT_TAG/--tag must be a nonempty Git tag name");
  if (options.fetchScope === "all" || (options.untrack ?? "none") !== "none") {
    throw new Error(
      "GIT_TAG/--tag requires --fetch-scope selected and --untrack none; omit the overrides",
    );
  }
  const remote = options.remote ?? "origin";
  const url = declaredRemotes(options.repo, options.remotes).get(remote);
  if (url === undefined) throw new Error(`selected remote '${remote}' is not declared`);
  return { kind: "tag", name: options.tag, remote, url };
}
