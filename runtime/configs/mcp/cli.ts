/** Public direct pilot; generated ordinary action admission is a later slice. */
import { parseArgs } from "node:util";
import { admitMcpOffer, runMcpOffer } from "./invocation.ts";
import { validatePlan } from "./guards.ts";
export async function main(argv: string[], validatorCommand: string[]): Promise<number> {
  const [command, ...args] = argv;
  if (command === "validate") {
    const { values } = parseArgs({ args, options: { plan: { type: "string" } } });
    if (!values.plan) throw new Error("MCP validation requires --plan");
    await validatePlan(values.plan);
    return 0;
  }
  if (!command || command === "--help") {
    console.log(
      "mcp install-offer --offer PATH --scope user|system [--target ID ...] [--record ID ...] [--force-enable] [--registry-policy PATH] [--dry-run] [--json]",
    );
    return 0;
  }
  if (command !== "install-offer") throw new Error("unknown MCP command");
  const { values } = parseArgs({
    args,
    options: {
      offer: { type: "string" },
      scope: { type: "string", default: "user" },
      target: { type: "string", multiple: true },
      record: { type: "string", multiple: true },
      "registry-policy": { type: "string" },
      "force-enable": { type: "boolean" },
      "dry-run": { type: "boolean" },
      json: { type: "boolean" },
    },
  });
  if (!values.offer || !["user", "system"].includes(values.scope))
    throw new Error("MCP requires offer and valid scope");
  const batch = await admitMcpOffer({
    offer: values.offer,
    audience: values.scope as "user" | "system",
    targets: values.target,
    records: values.record,
    forceEnable: values["force-enable"],
    registryPolicy: values["registry-policy"],
  });
  const plan = {
    version: 1,
    offer: batch.offer,
    audience: batch.audience,
    records: batch.records,
    skipped: batch.skipped,
    receivers: batch.members.map((m) => ({
      id: m.id,
      forced: m.forced,
      definition: m.spec.identity,
      recipe: m.recipe,
      inputs: m.registrations.map((r) => r.destination),
      output: m.output,
      clientOutput: m.clientOutput,
      clientRepresentation: m.clientRepresentation,
    })),
  };
  if (values["dry-run"]) {
    console.log(JSON.stringify({ ...plan, dryRun: true, nativeValidation: "not run" }, null, 2));
    return 0;
  }
  const result = await runMcpOffer(batch, validatorCommand);
  console.log(
    values.json
      ? JSON.stringify({ ...plan, ...result }, null, 2)
      : [
          ...result.results.map(
            (r) =>
              `${r.id}\t${r.status}\t${r.clientRepresentation}${r.error ? `\t${r.error}` : ""}`,
          ),
          ...batch.skipped.map((s) => `${s.id}\tskipped\t${s.reason}`),
          `deliveries: ${result.results.length}`,
        ].join("\n"),
  );
  return result.code;
}
