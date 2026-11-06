/** Portable connection data only. Native projection/activation belongs to CONFIG. */
export const CONTRACT = "compfuzor.mcp.server/v1";
export type Capabilities = {
  contract: typeof CONTRACT;
  transports: ("local" | "remote")[];
  optionalFields: ("environment" | "headers" | "cwd")[];
  references: "none" | "native-dollar-env" | "rewrite-env";
};
export type PortableRecord = Record<string, unknown> & { type: "local" | "remote" };
export function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`${label} must be an object`);
  return value as Record<string, unknown>;
}
export function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim() || /[\0\r\n\t]/.test(value))
    throw new Error(`invalid ${label}`);
  return value;
}
export function capabilities(value: unknown): Capabilities {
  const raw = object(value, "MCP accepts");
  if (
    raw.contract !== CONTRACT ||
    !Array.isArray(raw.transports) ||
    !raw.transports.length ||
    raw.transports.some((v) => !["local", "remote"].includes(v)) ||
    !Array.isArray(raw.optionalFields) ||
    raw.optionalFields.some((v) => !["environment", "headers", "cwd"].includes(v)) ||
    !["none", "native-dollar-env", "rewrite-env"].includes(String(raw.references))
  )
    throw new Error("invalid MCP capabilities");
  return raw as Capabilities;
}
export function portableRecord(value: unknown): PortableRecord {
  const raw = object(value, "MCP record");
  const allowed =
    raw.type === "local"
      ? ["type", "command", "environment", "cwd"]
      : raw.type === "remote"
        ? ["type", "url", "headers"]
        : [];
  if (!allowed.length || Object.keys(raw).some((key) => !allowed.includes(key)))
    throw new Error("invalid portable MCP fields/transport (activation is receiver-owned)");
  if (raw.type === "local") {
    if (
      !Array.isArray(raw.command) ||
      !raw.command.length ||
      raw.command.some((v) => typeof v !== "string") ||
      !raw.command[0]
    )
      throw new Error("MCP local command requires nonempty argv");
    if (raw.cwd !== undefined) text(raw.cwd, "MCP cwd");
  } else text(raw.url, "MCP url");
  for (const key of ["headers", "environment"])
    if (raw[key] !== undefined) {
      if (Object.values(object(raw[key], key)).some((v) => typeof v !== "string"))
        throw new Error(`MCP ${key} requires string values`);
    }
  // Reference syntax is intentionally narrower than shell interpolation.
  for (const value of strings(raw))
    if (value.replace(/\$\{[A-Za-z_][A-Za-z0-9_]*\}/g, "").includes("${"))
      throw new Error("unsupported MCP reference form");
  return raw as PortableRecord;
}
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}
export function incompatibility(record: PortableRecord, accepts: Capabilities): string | undefined {
  if (!accepts.transports.includes(record.type)) return `unsupported transport ${record.type}`;
  for (const field of ["environment", "headers", "cwd"] as const)
    if (record[field] !== undefined && !accepts.optionalFields.includes(field))
      return `unsupported field ${field}`;
  if (
    accepts.references === "none" &&
    strings(record).some((v) => /\$\{[A-Za-z_][A-Za-z0-9_]*\}/.test(v))
  )
    return "receiver does not support environment references";
  return undefined;
}
