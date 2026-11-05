#!/usr/bin/env node
/** CONFIG processor: ordered JSON contributions -> one native GRUB shell drop-in.
 * Self-contained because it is deployed raw. No shell evaluation of input data.
 */
import { readFile, writeFile, realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

type Operation = ["set" | "add" | "remove", string];
type Plan = {
  settings: Map<string, string>;
  kernel: Operation[];
  defaultKernel: Operation[];
  rootflags: Operation[];
};

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${label}: expected an object`);
  return value as Record<string, unknown>;
}
function known(value: Record<string, unknown>, keys: string[], label: string): void {
  for (const key of Object.keys(value))
    if (!keys.includes(key)) throw new Error(`${label}: unknown field ${key}`);
}
function scalar(value: unknown, label: string): string {
  if (!["string", "number", "boolean"].includes(typeof value) || /[\0\r\n\t]/.test(String(value)))
    throw new Error(`${label}: expected a single-line scalar`);
  return String(value);
}
function key(value: string): string {
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(value))
    throw new Error(`invalid argument key: ${value}`);
  return value;
}
function token(name: string, value: unknown, root: boolean): string {
  key(name);
  if (!root && name === "rootflags")
    throw new Error("use the rootflags field to compose root mount options");
  if (value === true) return name;
  const text = scalar(value, name);
  if (root && /[,\s"'\\]/.test(text))
    throw new Error(`${name}: rootflags values must be bare comma-free option values`);
  return `${name}=${!root && /[\s"'\\]/.test(text) ? JSON.stringify(text) : text}`;
}
function operations(value: unknown, root: boolean, label: string): Operation[] {
  const declaration = object(value, label);
  known(declaration, ["set", "add", "remove"], label);
  const result: Operation[] = [];
  if (declaration.remove !== undefined) {
    if (!Array.isArray(declaration.remove))
      throw new Error(`${label}.remove: expected an array of keys`);
    for (const name of declaration.remove) {
      if (typeof name !== "string") throw new Error(`${label}.remove: expected string keys`);
      if (!root && name === "rootflags")
        throw new Error("rootflags must be managed through its own field");
      result.push(["remove", key(name)]);
    }
  }
  if (declaration.set !== undefined) {
    for (const [name, setting] of Object.entries(object(declaration.set, `${label}.set`)))
      result.push(["set", token(name, setting, root)]);
  }
  if (declaration.add !== undefined) {
    if (root || !Array.isArray(declaration.add))
      throw new Error(`${label}.add: supported only for kernel argument arrays`);
    for (const item of declaration.add) {
      if (typeof item !== "string" || /[\s\0\r\n\t"'\\]/.test(item) || !item)
        throw new Error(`${label}.add: expected bare argument tokens`);
      const name = key(item.split("=", 1)[0]!);
      if (name === "rootflags") throw new Error("use the rootflags field");
      result.push(["add", item]);
    }
  }
  return result;
}

export function compileContributions(inputs: Array<{ name: string; value: unknown }>): Plan {
  const plan: Plan = { settings: new Map(), kernel: [], defaultKernel: [], rootflags: [] };
  for (const input of inputs) {
    const data = object(input.value, input.name);
    known(data, ["settings", "kernel", "default_kernel", "rootflags"], input.name);
    if (data.settings !== undefined) {
      for (const [name, value] of Object.entries(object(data.settings, `${input.name}.settings`))) {
        if (
          !/^GRUB_[A-Z0-9_]+$/.test(name) ||
          ["GRUB_CMDLINE_LINUX", "GRUB_CMDLINE_LINUX_DEFAULT"].includes(name)
        )
          throw new Error(`${input.name}: use structured kernel fields instead of ${name}`);
        plan.settings.set(name, scalar(value, name));
      }
    }
    if (data.kernel !== undefined)
      plan.kernel.push(...operations(data.kernel, false, `${input.name}.kernel`));
    if (data.default_kernel !== undefined)
      plan.defaultKernel.push(
        ...operations(data.default_kernel, false, `${input.name}.default_kernel`),
      );
    if (data.rootflags !== undefined)
      plan.rootflags.push(...operations(data.rootflags, true, `${input.name}.rootflags`));
  }
  return plan;
}

const quote = (text: string): string => `'${text.replaceAll("'", `'"'"'`)}'`;
const encode = (ops: Operation[]): string => ops.map(([op, arg]) => `${op}\t${arg}`).join("\n");

// Runtime reads the pre-existing GRUB variables when grub-mkconfig SOURCES
// the drop-in. Preserve quoted foreign tokens without evaluating them. Ops
// are passed via environment (awk -v would interpret backslash escapes).
const editor = String.raw`
function die(message) { print "compfuzor grub: " message > "/dev/stderr"; exit 2 }
function parse(s,    i,c,q,escaped,current) {
  delete P; PN=0; q=""; escaped=0; current=""
  for (i=1; i<=length(s); i++) {
    c=substr(s,i,1)
    if (escaped) { current=current c; escaped=0; continue }
    if (c=="\\" && q!="\047") { current=current c; escaped=1; continue }
    if (q!="") { current=current c; if(c==q) q=""; continue }
    if (c=="\042" || c=="\047") { q=c; current=current c; continue }
    if (c ~ /[[:space:]]/) { if(current!="") P[++PN]=current; current=""; continue }
    current=current c
  }
  if (q!="" || escaped) die("unbalanced quoting in existing kernel arguments")
  if (current!="") P[++PN]=current
}
function argkey(token,    k) { k=token; sub(/=.*/,"",k); return k }
function remove(k,    i,j) { j=0; for(i=1;i<=N;i++) if(argkey(T[i])!=k) T[++j]=T[i]; N=j }
function put(token,    k,i,j,found) {
  k=argkey(token); j=0; found=0
  for(i=1;i<=N;i++) {
    if(argkey(T[i])==k) { if(!found) { T[++j]=token; found=1 } }
    else T[++j]=T[i]
  }
  N=j; if(!found) T[++N]=token
}
function collect(s,    i,j,n,v,opts) {
  parse(s)
  for(i=1;i<=PN;i++) if(argkey(P[i])=="rootflags") {
    v=substr(P[i],11)
    if(v ~ /[[:space:]\042\047\\]/) die("quoted/spaced rootflags require explicit operator normalization")
    n=split(v,opts,","); for(j=1;j<=n;j++) if(opts[j]!="") put(opts[j])
  }
}
BEGIN {
  N=0; root=ENVIRON["CF_GRUB_ROOT"]=="1"
  if(root) { collect(ENVIRON["CF_GRUB_INPUT"]); collect(ENVIRON["CF_GRUB_EXTRA"]) }
  else { parse(ENVIRON["CF_GRUB_INPUT"]); for(i=1;i<=PN;i++) T[++N]=P[i] }
  count=split(ENVIRON["CF_GRUB_OPS"],ops,"\n")
  for(opidx=1;opidx<=count;opidx++) {
    if(ops[opidx]=="") continue
    tab=index(ops[opidx],"\t"); operation=substr(ops[opidx],1,tab-1); argument=substr(ops[opidx],tab+1)
    if(operation=="remove") remove(argument)
    else if(operation=="set") put(argument)
    else if(operation=="add") { found=0; for(i=1;i<=N;i++) if(T[i]==argument) found=1; if(!found) T[++N]=argument }
  }
  if(root && N>0) printf "rootflags="
  separator=""; for(i=1;i<=N;i++) { printf "%s%s",separator,T[i]; separator=root ? "," : " " }
  printf "\n"
  exit
}`;

export function renderDropin(plan: Plan): string {
  const result = [
    "# Generated by grub.etc.pb from selected CONFIG contributions.",
    "# Native Debian grub-mkconfig drop-in; no dependency on this deployment at boot.",
  ];
  const edit = (source: string, ops: Operation[], extra = '""', root = false): string =>
    `_cf_grub_edit "\${${source}:-}" ${quote(encode(ops))} ${extra} ${root ? 1 : 0}`;
  if (plan.kernel.length || plan.defaultKernel.length || plan.rootflags.length) {
    result.push(
      `_cf_grub_edit() { CF_GRUB_INPUT="$1" CF_GRUB_OPS="$2" CF_GRUB_EXTRA="$3" CF_GRUB_ROOT="$4" awk ${quote(editor)}; }`,
    );
    result.push(`_cf_grub_linux="$(${edit("GRUB_CMDLINE_LINUX", plan.kernel)})" || return 1`);
    result.push(
      `_cf_grub_default="$(${edit("GRUB_CMDLINE_LINUX_DEFAULT", plan.defaultKernel)})" || return 1`,
    );
    if (plan.rootflags.length) {
      result.push(
        `_cf_grub_root="$(${edit("_cf_grub_linux", plan.rootflags, '"$_cf_grub_default"', true)})" || return 1`,
      );
      result.push(
        `_cf_grub_linux="$(${edit("_cf_grub_linux", [["remove", "rootflags"]])})" || return 1`,
      );
      result.push(
        `_cf_grub_default="$(${edit("_cf_grub_default", [["remove", "rootflags"]])})" || return 1`,
      );
      result.push(
        '_cf_grub_linux="${_cf_grub_linux}${_cf_grub_linux:+${_cf_grub_root:+ }}${_cf_grub_root}"',
      );
    }
    result.push(
      'GRUB_CMDLINE_LINUX="$_cf_grub_linux"',
      'GRUB_CMDLINE_LINUX_DEFAULT="$_cf_grub_default"',
      "unset _cf_grub_linux _cf_grub_default _cf_grub_root",
      "unset -f _cf_grub_edit",
    );
  }
  for (const [name, value] of plan.settings) result.push(`${name}=${quote(value)}`);
  return result.join("\n") + "\n";
}

export async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { config: { type: "string" }, inputs: { type: "string" }, out: { type: "string" } },
  });
  const manifest = values.inputs ?? process.env.CONFIG_INPUTS_FILE;
  const output = values.out ?? process.env.CONFIG_CANDIDATE;
  if (!manifest || !output)
    throw new Error("CONFIG_INPUTS_FILE and CONFIG_CANDIDATE (or --inputs/--out) are required");
  const rows = (await readFile(manifest, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const fields = line.split("\t");
      if (!fields[2]) throw new Error("malformed CONFIG input manifest");
      return { name: fields[1]!, path: fields[2] };
    });
  const inputs = await Promise.all(
    rows.map(async (row) => ({
      name: row.name,
      value: JSON.parse(await readFile(row.path, "utf8")) as unknown,
    })),
  );
  await writeFile(output, renderDropin(compileContributions(inputs)));
}

if (process.argv[1]) {
  Promise.all([realpath(process.argv[1]), realpath(fileURLToPath(import.meta.url))])
    .then(([a, b]) => {
      if (a === b) return main();
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    });
}
