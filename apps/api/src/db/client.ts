import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export type AppDatabase = NodePgDatabase<typeof schema>;

export function createPgPool(databaseUrl: string): Pool {
  const needsSsl =
    databaseUrl.includes('neon.tech') ||
    databaseUrl.includes('sslmode=require') ||
    databaseUrl.includes('supabase.co');

  return new Pool({
    connectionString: databaseUrl,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
}

export function createDatabase(databaseUrl: string): { db: AppDatabase; pool: Pool } {
  const pool = createPgPool(databaseUrl);
  const db = drizzle(pool, { schema });
  return { db, pool };
}
