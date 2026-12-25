export { createApp, type CreateAppOptions } from './app.js';
export { SCHEMA_DDL } from './db/bootstrap.js';
export { createDatabase, type AppDatabase } from './db/client.js';
export * as schema from './db/schema.js';
export { seedCatalog, type SeedSummary } from './db/seed.js';
export { AuthService, type AuthenticatedUser } from './modules/auth/auth.service.js';
