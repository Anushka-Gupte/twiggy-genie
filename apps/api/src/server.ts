import { createAppWithServices } from './app.js';
import { loadEnv } from './config/env.js';
import { SCHEMA_DDL } from './db/bootstrap.js';
import { createDatabase } from './db/client.js';

const env = loadEnv();
const { db, pool } = createDatabase(env.DATABASE_URL);

// Ensure any newly added tables (e.g., group_orders) exist idempotently on boot
await pool.query(SCHEMA_DDL).catch((err) => {
  console.warn('[Twiggy API] Schema bootstrap warning:', err instanceof Error ? err.message : err);
});

const { app, services } = createAppWithServices({
  db,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  corsOrigin: env.CORS_ORIGIN,
  orderSimulatorStepSeconds: env.ORDER_SIMULATOR_STEP_SECONDS,
});

services.orderSimulator.start();
void services.catalogService.warmCatalogCache().catch(() => {});

const server = app.listen(env.API_PORT, () => {
  console.log(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'info',
      event: 'server_started',
      service: 'twiggy-api',
      url: `http://localhost:${env.API_PORT}`,
      node_env: env.NODE_ENV,
    }),
  );
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down Twiggy API...`);
  services.orderSimulator.stop();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
