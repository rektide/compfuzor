import { afterEach, expect, test, vi } from "vitest";
import { join } from "node:path";
import { resolvePathSelector, validatePathSelector } from "../../files/config/context.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

const label = "test selector";

test("literal and env selectors keep their existing resolution", () => {
  vi.stubEnv("HOME", "/home/tester");
  expect(resolvePathSelector({ path: "/scratch/app.conf" }, undefined, label)).toBe("/scratch/app.conf");
  expect(resolvePathSelector({ path: "${XDG_CONFIG_HOME}/zsh/zimfw.conf" }, undefined, label)).toBe(
    "/home/tester/.config/zsh/zimfw.conf",
  );
  expect(
    resolvePathSelector({ env: "ZIM_CONFIG_FILE", default: { path: "${HOME}/zimrc" } }, undefined, label),
  ).toBe("/home/tester/zimrc");
});

test("suffix composes onto the env-selected root and its default", () => {
  vi.stubEnv("HOME", "/home/tester");
  const zshenv = { env: "ZDOTDIR", default: { path: "${HOME}" }, suffix: ".zshenv" };
  vi.stubEnv("ZDOTDIR", "");
  expect(resolvePathSelector(zshenv, undefined, label)).toBe("/home/tester/.zshenv");
  vi.stubEnv("ZDOTDIR", "/alternate zdot");
  expect(resolvePathSelector(zshenv, undefined, label)).toBe("/alternate zdot/.zshenv");
  // An ignored env value falls through to the default, then the suffix.
  const ignored = { env: "ZDOTDIR", ignore: ["/alternate zdot"], default: { path: "${HOME}" }, suffix: ".zshrc" };
  expect(resolvePathSelector(ignored, undefined, label)).toBe("/home/tester/.zshrc");
  // Multi-segment suffixes normalize.
  vi.stubEnv("XDG_CONFIG_HOME", "/xdg");
  expect(
    resolvePathSelector({ env: "XDG_CONFIG_HOME", suffix: "zsh/./startup" }, undefined, label),
  ).toBe("/xdg/zsh/startup");
});

test("suffix validation rejects escape, absolute, and runtime-expression forms", () => {
  expect(() => validatePathSelector({ env: "ZDOTDIR", suffix: "/abs" }, label)).toThrow("suffix");
  expect(() => validatePathSelector({ env: "ZDOTDIR", suffix: "../escape" }, label)).toThrow("suffix");
  expect(() => validatePathSelector({ env: "ZDOTDIR", suffix: "${HOME}/x" }, label)).toThrow("suffix");
  expect(() => validatePathSelector({ path: join("relative", "x"), suffix: ".zshenv" }, label)).toThrow(
    "suffix requires env",
  );
  expect(validatePathSelector({ env: "ZDOTDIR", default: { path: "${HOME}" }, suffix: ".zshenv" }, label)).toEqual({
    env: "ZDOTDIR",
    default: { path: "${HOME}" },
    suffix: ".zshenv",
  });
});
