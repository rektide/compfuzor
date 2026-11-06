import { Context, Schema } from "effect";
import { AbsolutePath } from "../core/binding.ts";

export const ImageAddress = Schema.Struct({
  id: Schema.String,
  root: AbsolutePath,
  audience: Schema.Literals(["system", "user"]),
  account: Schema.String.check(
    Schema.makeFilter<string>(
      (value) =>
        /^[a-z_][a-z0-9_-]*\$?$/.test(value) || "Expected an intended service account name",
    ),
  ),
  architecture: Schema.String,
});
/** Domain-owned material address. This is NOT a live manager connection or authority. */
export class ImageTarget extends Context.Service<ImageTarget, typeof ImageAddress.Type>()(
  "runtime2/images/Target",
) {}
export const unitDirectory = (target: typeof ImageAddress.Type) =>
  `usr/lib/systemd/${target.audience}`;
export const configDirectory = (target: typeof ImageAddress.Type) =>
  target.audience === "system"
    ? "etc/runtime2/components"
    : `usr/share/runtime2/accounts/${encodeURIComponent(target.account)}/components`;
