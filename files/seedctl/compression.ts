/** Btrfs policy for provisioned seeds, not generic replication. */
export const seedCompression = 'zstd:5' as const
export const legacySeedCompression = 'zstd:3' as const
export type SeedCompression = typeof seedCompression | typeof legacySeedCompression
