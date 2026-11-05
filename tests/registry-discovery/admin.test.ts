import { afterEach, describe, expect, it } from "vitest";
import { chmod, mkdir, readFile, readlink, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fixtures } from "./fixtures.ts";
import {
  administer,
  applyAdministration,
  planAdministration,
  type AdministrationAction,
} from "../../runtime/registry/admin.ts";
import { keybindingConsumers, keybindingProviders } from "../../runtime/keybindings/registry.ts";
import { zimProviders } from "../../runtime/zim/registry.ts";
import { explicitPolicy, registryPolicy } from "../../runtime/registry/policy.ts";
import { inspectRegistry, lookup } from "../../runtime/registry/read.ts";
import { register } from "../../runtime/registry/register.ts";
import type { Domain } from "../../runtime/registry/model.ts";

const roots: string[] = [];
async function setup() {
  const f = await fixtures();
  roots.push(f.root);
  return {
    ...f,
    request(action: AdministrationAction, targetRoot?: string) {
      return { domain: keybindingConsumers, policy: f.policy, id: "deck-main", action, targetRoot };
    },
  };
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("persistent registry administration", () => {
  it("renames local references, preserves bytes and relative link text, and survives owner reinstallation", async () => {
    const f = await setup();
    const path = join(f.writable, "deck-main.JSON");
    await symlink("../owners/deck-main.json", path);
    const original = await readFile(f.consumer, "utf8");
    const disabled = await administer(f.request("disable"));
    expect(disabled).toMatchObject({
      disposition: "change",
      applied: true,
      before: { state: "active" },
      after: { state: "disabled", storage: "disabled", metadataEnabled: true },
    });
    expect(await readlink(`${path}.disabled`)).toBe("../owners/deck-main.json");
    expect(await administer(f.request("disable"))).toMatchObject({ disposition: "current" });
    expect(
      await register({ domain: keybindingConsumers, policy: f.policy, source: f.consumer }),
    ).toMatchObject({ disposition: "current", participation: "disabled" });
    const enabled = await administer(f.request("enable"));
    expect(enabled.after).toMatchObject({ state: "active", winner: path });
    expect(await readlink(path)).toBe("../owners/deck-main.json");
    expect(await readFile(f.consumer, "utf8")).toBe(original);
  });

  it("can rename an explicit operator regular-file slot without rewriting its contents", async () => {
    const f = await setup();
    const path = join(f.overlay, "deck-main.JSON.DISABLED");
    const bytes = await readFile(f.consumer);
    await writeFile(path, bytes);
    const plan = await administer(f.request("enable", f.overlay));
    expect(plan.after.state).toBe("active");
    expect(await readFile(join(f.overlay, "deck-main.JSON"))).toEqual(bytes);
  });

  it("references a read-only lower descriptor instead of renaming or copying lower ownership", async () => {
    const f = await setup();
    const lower = join(f.lower, "deck-main.json");
    await symlink(f.consumer, lower);
    await chmod(f.lower, 0o555);
    try {
      const disabled = await administer(f.request("disable"));
      expect(disabled.effect).toMatchObject({
        kind: "link",
        source: f.consumer,
        destination: join(f.writable, "deck-main.json.disabled"),
      });
      expect(await readlink(lower)).toBe(f.consumer);
      expect(await readlink(join(f.writable, "deck-main.json.disabled"))).toBe(f.consumer);
      expect((await administer(f.request("enable"))).after.state).toBe("active");
    } finally {
      await chmod(f.lower, 0o755);
    }
  });

  it("enables a retained lower filename disable via an upper reference but never bypasses owner metadata", async () => {
    const f = await setup();
    await symlink(f.consumer, join(f.lower, "deck-main.json.disabled"));
    expect((await administer(f.request("enable"))).after.state).toBe("active");
    const payload = JSON.parse(await readFile(f.consumer, "utf8"));
    await writeFile(f.consumer, JSON.stringify({ ...payload, enabled: false }));
    const disabled = await administer(f.request("disable"));
    expect(disabled.after).toMatchObject({
      state: "disabled",
      storage: "disabled",
      metadataEnabled: false,
    });
    const enabled = await administer(f.request("enable"));
    expect(enabled).toMatchObject({
      disposition: "blocked",
      applied: false,
      after: { state: "disabled" },
    });
    expect(enabled.reason).toContain("owner metadata enabled:false");
    expect(await readlink(join(f.writable, "deck-main.json.disabled"))).toBe(f.consumer);
    expect(JSON.parse(await readFile(f.consumer, "utf8")).enabled).toBe(false);
  });

  it("masks/unmasks without removing definitions, restores disables, and is idempotent", async () => {
    const f = await setup();
    await symlink(f.consumer, join(f.writable, "deck-main.json.disabled"));
    const request = f.request("mask", f.overlay);
    const plan = await planAdministration(request);
    expect(plan).toMatchObject({
      applied: false,
      disposition: "change",
      before: { state: "disabled" },
      after: { state: "masked" },
    });
    await expect(readlink(join(f.overlay, "deck-main.json"))).rejects.toThrow();
    expect((await applyAdministration(request, plan)).applied).toBe(true);
    expect(await applyAdministration(request, plan)).toMatchObject({ disposition: "current" });
    expect(await administer(request)).toMatchObject({ disposition: "current" });
    expect(await administer(f.request("enable"))).toMatchObject({ after: { state: "masked" } });
    expect(await readlink(join(f.overlay, "deck-main.json"))).toBe("/dev/null");
    const unmask = await administer(f.request("unmask", f.overlay));
    expect(unmask.after).toMatchObject({ state: "active" });
    expect(await administer(f.request("unmask", f.overlay))).toMatchObject({
      disposition: "current",
    });
    await administer(f.request("disable"));
    await administer(request);
    expect((await administer(f.request("unmask", f.overlay))).after.state).toBe("disabled");
  });

  it("can mask an absent identity and remove just that mask without requiring a payload", async () => {
    const f = await setup();
    const masked = await administer(f.request("mask"));
    expect(masked).toMatchObject({ before: { state: "missing" }, after: { state: "masked" } });
    expect(await administer(f.request("enable"))).toMatchObject({ disposition: "blocked" });
    expect((await administer(f.request("unmask"))).after.state).toBe("missing");
    expect(await administer(f.request("disable"))).toMatchObject({ disposition: "blocked" });
  });

  it("does not overwrite an owner with a mask or treat unmask as definition removal", async () => {
    const f = await setup();
    await symlink(f.consumer, join(f.writable, "deck-main.json"));
    expect(await administer(f.request("mask"))).toMatchObject({
      disposition: "blocked",
      effect: { kind: "none" },
    });
    expect(await administer(f.request("unmask"))).toMatchObject({ disposition: "current" });
    expect(await readlink(join(f.writable, "deck-main.json"))).toBe(f.consumer);
  });

  it("reports higher overrides and masks while editing only the requested lower layer", async () => {
    const f = await setup();
    await symlink(f.consumer, join(f.writable, "deck-main.json"));
    await symlink("/dev/null", join(f.overlay, "deck-main.json"));
    const lower = await administer(f.request("disable"));
    expect(lower).toMatchObject({
      disposition: "change",
      before: { state: "masked" },
      after: { state: "masked" },
    });
    expect(lower.reason).toContain("higher layer remains authoritative");
    await administer(f.request("unmask", f.overlay));
    expect(lookup(await inspectRegistry(keybindingConsumers, f.policy), "deck-main").state).toBe(
      "disabled",
    );
    await writeFile(join(f.overlay, "deck-main.json"), await readFile(f.consumer));
    expect((await administer(f.request("disable"))).after.state).toBe("active");
  });

  it("never pulls a higher declaration down into an empty lower target", async () => {
    const f = await setup();
    await symlink(f.consumer, join(f.overlay, "deck-main.json"));
    expect(await administer(f.request("disable"))).toMatchObject({
      disposition: "blocked",
      after: { state: "active" },
    });
  });

  it("blocks target conflicts/invalid definitions and occupied non-discoverable destinations", async () => {
    const f = await setup();
    const path = join(f.writable, "deck-main.json");
    await symlink(f.consumer, path);
    await symlink(f.consumer, `${path}.disabled`);
    for (const action of ["enable", "disable", "mask", "unmask"] as const)
      expect(await administer(f.request(action))).toMatchObject({ disposition: "blocked" });
    await rm(`${path}.disabled`);
    await rm(path);
    await writeFile(path, "bad-json");
    expect(await administer(f.request("disable"))).toMatchObject({ disposition: "blocked" });
    await rm(path);
    await symlink(f.consumer, `${path}.disabled`);
    await mkdir(path);
    expect(await administer(f.request("enable"))).toMatchObject({
      disposition: "blocked",
      reason: expect.stringContaining("occupied"),
    });
    expect(await readlink(`${path}.disabled`)).toBe(f.consumer);
  });

  it("a separate higher mask can cover a lower invalid/conflicting identity and unmask reveals it", async () => {
    const f = await setup();
    await writeFile(join(f.writable, "deck-main.json"), "bad");
    expect((await administer(f.request("mask", f.overlay))).after.state).toBe("masked");
    expect((await administer(f.request("unmask", f.overlay))).after.state).toBe("invalid");
    await symlink(f.consumer, join(f.writable, "deck-main.json.disabled"));
    expect((await administer(f.request("mask", f.overlay))).after.state).toBe("masked");
    expect((await administer(f.request("unmask", f.overlay))).after.state).toBe("conflict");
  });

  it("guards all selected topology, payload bytes and request/parent binding before edits", async () => {
    const f = await setup();
    const path = join(f.writable, "deck-main.json");
    await symlink(f.consumer, path);
    const request = f.request("disable");
    const plan = await planAdministration(request);
    await symlink("/dev/null", join(f.overlay, "deck-main.json"));
    await expect(applyAdministration(request, plan)).rejects.toThrow("changed");
    await rm(join(f.overlay, "deck-main.json"));
    await writeFile(f.consumer, `${await readFile(f.consumer, "utf8")}\n`);
    await expect(applyAdministration(request, plan)).rejects.toThrow("source changed");
    const next = await planAdministration(request);
    await expect(applyAdministration({ ...request, targetRoot: f.overlay }, next)).rejects.toThrow(
      "disagrees",
    );
    const moved = `${f.writable}-moved`;
    await rename(f.writable, moved);
    await symlink(moved, f.writable);
    await expect(applyAdministration(request, next)).rejects.toThrow("parent changed");
    expect(await readlink(path)).toBe(f.consumer);
  });

  it("guards absent slots/alternate spellings but tolerates unrelated registration and root creation", async () => {
    const f = await setup();
    const request = f.request("mask", f.overlay);
    const plan = await planAdministration(request);
    await symlink(f.consumer, join(f.overlay, "deck-main.JSON.DISABLED"));
    await expect(applyAdministration(request, plan)).rejects.toThrow("changed");
    await rm(join(f.overlay, "deck-main.JSON.DISABLED"));
    await symlink(f.consumer, join(f.writable, "other.json"));
    expect((await applyAdministration(request, plan)).after.state).toBe("masked");
    const missing = join(f.root, "new-control-root");
    const policy = explicitPolicy("user", [f.lower, missing], missing);
    const fresh = { ...request, policy, targetRoot: missing };
    const freshPlan = await planAdministration(fresh);
    await mkdir(missing);
    await symlink(f.consumer, join(missing, "other.json"));
    expect((await applyAdministration(fresh, freshPlan)).after.state).toBe("masked");
  });

  it("rejects failed roots, unsafe/unconfigured target roots and physical layer aliases", async () => {
    const f = await setup();
    const request = f.request("mask");
    await expect(planAdministration({ ...request, targetRoot: "relative" })).rejects.toThrow(
      "absolute",
    );
    await expect(planAdministration({ ...request, targetRoot: f.owner })).rejects.toThrow("belong");
    await expect(planAdministration({ ...request, id: "../escape" })).rejects.toThrow("unsafe");
    const bad = join(f.root, "bad-root");
    await writeFile(bad, "not a directory");
    await expect(
      planAdministration({
        ...request,
        policy: explicitPolicy("user", [bad, f.writable], f.writable),
      }),
    ).rejects.toThrow("incompletely");
    const alias = join(f.root, "alias");
    await symlink(f.writable, alias);
    await expect(
      planAdministration({
        ...request,
        policy: explicitPolicy("user", [alias, f.writable], f.writable),
      }),
    ).rejects.toThrow("physically distinct");
  });

  it("is domain-neutral and system explicit roots never consult HOME/XDG", async () => {
    const f = await setup();
    for (const [domain, source, id] of [
      [keybindingProviders, f.provider, "media-keys-main"],
      [zimProviders, f.zim, "shell-tools"],
    ] as const) {
      const root = join(f.root, domain.collection);
      await mkdir(root, { recursive: true });
      await symlink(source, join(root, `${id}.json`));
      const policy = explicitPolicy("system", [root], root);
      const request = { domain: domain as Domain<unknown>, policy, id, action: "disable" as const };
      expect((await administer(request)).after.state).toBe("disabled");
    }
    const env = {
      HOME: f.owner,
      XDG_DATA_HOME: f.writable,
      XDG_CONFIG_HOME: f.overlay,
      XDG_DATA_DIRS: f.lower,
      XDG_CONFIG_DIRS: f.owner,
    };
    const defaults = registryPolicy("keybindings/consumers.d", "user", env);
    expect(defaults.writeRoot).toBe(join(f.writable, "compfuzor/keybindings/consumers.d"));
    expect(
      registryPolicy("keybindings/consumers.d", "system", env).roots.every(
        (root) => !root.startsWith(f.root),
      ),
    ).toBe(true);
  });
});

async function cli(args: string[], home: string, entry = "runtime/cli/registry.ts") {
  const child = spawn(process.execPath, [entry, ...args], {
    env: {
      ...process.env,
      HOME: home,
      XDG_DATA_HOME: join(home, "xdg-data"),
      XDG_CONFIG_HOME: join(home, "xdg-config"),
      XDG_DATA_DIRS: join(home, "xdg-site-data"),
      XDG_CONFIG_DIRS: join(home, "xdg-site-config"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "",
    stderr = "";
  child.stdout.on("data", (data) => {
    stdout += String(data);
  });
  child.stderr.on("data", (data) => {
    stderr += String(data);
  });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  return { code, stdout, stderr };
}

it("exposes CLI dry-run, layer selection, before/after explanations, blocked exit and completion in source and bundled runtime", async () => {
  const f = await setup();
  await symlink(f.consumer, join(f.writable, "deck-main.json"));
  const common = [
    "--collection",
    "keybinding-consumers",
    "--scope",
    "user",
    "--root",
    f.lower,
    "--root",
    f.writable,
    "--root",
    f.overlay,
    "--write-root",
    f.writable,
  ];
  const dry = await cli(["disable", "deck-main", ...common, "--dry-run", "--json"], f.root);
  expect(dry.code, dry.stderr).toBe(0);
  expect(JSON.parse(dry.stdout)).toMatchObject({
    applied: false,
    before: { state: "active" },
    after: { state: "disabled" },
  });
  expect(await readlink(join(f.writable, "deck-main.json"))).toBe(f.consumer);
  const disabled = await cli(
    ["registry", "disable", "deck-main", ...common],
    f.root,
    "runtime/compfuzor-runtime.mjs",
  );
  expect(disabled.code, disabled.stderr).toBe(0);
  expect(disabled.stdout).toContain("before:active");
  expect(disabled.stdout).toContain("after:disabled");
  const masked = await cli(
    ["registry", "mask", "deck-main", ...common, "--target-root", f.overlay, "--json"],
    f.root,
    "files/runtime/compfuzor-runtime.ts",
  );
  expect(masked.code, masked.stderr).toBe(0);
  expect(JSON.parse(masked.stdout).after.state).toBe("masked");
  const blocked = await cli(
    ["enable", "deck-main", ...common, "--target-root", f.overlay, "--json"],
    f.root,
  );
  expect(blocked.code, blocked.stderr).toBe(1);
  expect(JSON.parse(blocked.stdout).disposition).toBe("blocked");
  const unmask = await cli(["unmask", "deck-main", ...common, "--target-root", f.overlay], f.root);
  expect(unmask.code, unmask.stderr).toBe(0);
  expect(unmask.stdout).toContain("after:disabled");
  const complete = await cli(["complete", ...common, "--word", "disable", "--word", ""], f.root);
  expect(complete.stdout).toContain("deck-main\tdisabled");
  const layers = await cli(
    ["complete", ...common, "--word", "mask", "--word=--target-root", "--word", ""],
    f.root,
  );
  expect(layers.stdout).toContain(f.overlay);
}, 20000);

it("uses isolated invocation XDG roots by default and preserves registry-policy selection in completion", async () => {
  const f = await setup();
  const domain = keybindingConsumers;
  const writable = join(f.root, "xdg-data/compfuzor", domain.collection);
  const masks = join(f.root, "xdg-config/compfuzor/keybindings/consumers.mask.d");
  await mkdir(writable, { recursive: true });
  await symlink(f.consumer, join(writable, "deck-main.json"));
  const common = ["--collection", "keybinding-consumers", "--scope", "user"];
  const disabled = await cli(["disable", "deck-main", ...common, "--json"], f.root);
  expect(disabled.code, disabled.stderr).toBe(0);
  expect(JSON.parse(disabled.stdout)).toMatchObject({
    targetRoot: writable,
    after: { state: "disabled" },
  });
  const mask = await cli(
    ["mask", "deck-main", ...common, "--target-root", masks, "--json"],
    f.root,
  );
  expect(mask.code, mask.stderr).toBe(0);
  expect(await readlink(join(masks, "deck-main.json"))).toBe("/dev/null");
  const lower = join(f.lower, "deck-main.json");
  await symlink(f.consumer, lower);
  const paired = join(f.root, "policy.json");
  await writeFile(
    paired,
    JSON.stringify({
      version: 1,
      audiences: {
        user: {
          consumers: {
            roots: [{ path: f.lower }, { path: f.overlay }],
            writeRoot: { path: f.overlay },
          },
          providers: { roots: [{ path: f.writable }], writeRoot: { path: f.writable } },
        },
      },
    }),
  );
  const planned = await cli(
    ["disable", "deck-main", ...common, "--registry-policy", paired, "--dry-run", "--json"],
    f.root,
  );
  expect(planned.code, planned.stderr).toBe(0);
  expect(JSON.parse(planned.stdout)).toMatchObject({
    targetRoot: f.overlay,
    before: { state: "active" },
    after: { state: "disabled" },
  });
  const completion = await cli(
    ["complete", "--", "disable", ...common, "--registry-policy", paired, "--target-root", ""],
    f.root,
  );
  expect(completion.code, completion.stderr).toBe(0);
  expect(completion.stdout).toContain(f.overlay);
  expect(completion.stdout).not.toContain("xdg-config");
  const applied = await cli(
    ["disable", "deck-main", ...common, "--registry-policy", paired, "--json"],
    f.root,
  );
  expect(applied.code, applied.stderr).toBe(0);
  expect(JSON.parse(applied.stdout).applied).toBe(true);
  expect(await readlink(join(f.overlay, "deck-main.json.disabled"))).toBe(f.consumer);
  expect(await readlink(lower)).toBe(f.consumer);
}, 20000);
