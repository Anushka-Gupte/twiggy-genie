import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { SCHEMA_DDL } from '../../src/db/bootstrap.js';
import type { AppDatabase } from '../../src/db/client.js';
import * as schema from '../../src/db/schema.js';

export interface TestDbContext {
  db: AppDatabase;
  client: PGlite;
  close: () => Promise<void>;
}

export async function createTestDb(): Promise<TestDbContext> {
  const client = new PGlite();
  await client.exec(SCHEMA_DDL);
  const db = drizzle(client, { schema }) as unknown as AppDatabase;
  return {
    db,
    client,
    close: async () => {
      await client.close();
    },
  };
}
