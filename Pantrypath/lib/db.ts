import 'server-only';

import { Pool } from 'pg';

declare global {
  // Keep one pool per development process; serverless deployments manage pool lifecycle per instance.
  var pantryPathPool: Pool | undefined;
}

function databaseUrl(): string {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error('DATABASE_URL is required for database access.');
  return value;
}

export function getDatabasePool(): Pool {
  if (!globalThis.pantryPathPool) {
    globalThis.pantryPathPool = new Pool({
      connectionString: databaseUrl(),
      // Supabase requires TLS for hosted connections. sslmode in DATABASE_URL is respected by pg.
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000,
      query_timeout: 20_000,
    });
  }
  return globalThis.pantryPathPool;
}
