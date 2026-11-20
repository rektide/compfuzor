/** Shared fixed format argv for the repart draft and seedctl's bound layout draft. */
export function seedFormatArgs(seed: string, dryRun: boolean): string[] {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(seed)) throw new Error('invalid layout seed in draft')
  return ['--offline=yes', '--empty=force', `--dry-run=${dryRun ? 'yes' : 'no'}`, `--seed=${seed}`]
}
