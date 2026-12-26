/** Connection string for runtime queries (pooled is fine). Server-side only. */
export function databaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    ""
  );
}

export function dbConfigured(): boolean {
  return databaseUrl() !== "";
}
