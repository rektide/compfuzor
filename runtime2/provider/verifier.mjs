import { readFile, lstat, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Deliberately standard Node only: verification precedes importing any npm code.
const root = fileURLToPath(new URL(".", import.meta.url));
const descriptor = JSON.parse(await readFile(path.join(root, "provider.json"), "utf8"));
if (Number(process.versions.node.split(".")[0]) < 24)
  throw Error("retained provider requires Node >=24");
if (descriptor.abi !== "runtime2/native-host-v2" || descriptor.effect !== "4.0.0-rc.118")
  throw Error("provider ABI mismatch");
if (descriptor.provider.root !== path.resolve(root))
  throw Error("provider root changed; rebuild or explicitly rebind delivery");
const hash = (bytes) => createHash("sha512").update(bytes).digest("hex");
const actual = [];
const walk = async (directory) => {
  for (const name of await readdir(directory)) {
    const file = path.join(directory, name);
    const info = await lstat(file);
    if (info.isDirectory()) await walk(file);
    else {
      if (!info.isFile()) throw Error(`provider link or special entry: ${file}`);
      actual.push(path.relative(root, file));
    }
  }
};
await walk(root);
const expected = descriptor.files.map((entry) => entry.file).concat("provider.json");
if (
  actual.sort((a, b) => a.localeCompare(b)).join("\n") !==
  expected.sort((a, b) => a.localeCompare(b)).join("\n")
)
  throw Error("provider inventory mismatch");
for (const entry of descriptor.files) {
  const file = path.resolve(root, entry.file);
  if (!file.startsWith(root)) throw Error("outside provider");
  const info = await lstat(file);
  if ((info.mode & 0o777) !== entry.mode || hash(await readFile(file)) !== entry.digest)
    throw Error(`provider closure changed: ${file}`);
}
const identity = hash(
  JSON.stringify({
    files: [...descriptor.files].sort((a, b) => a.file.localeCompare(b.file)),
    modules: descriptor.modules,
    abi: descriptor.abi,
    node: descriptor.node,
  }),
);
if (identity !== descriptor.provider.revision) throw Error("provider closure identity mismatch");
const { run } = await import("./main.mjs");
run(process.argv.slice(2), descriptor.provider);
