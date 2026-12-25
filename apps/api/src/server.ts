import { createAppWithServices } from './app.js';
import { loadEnv } from './config/env.js';
import { createDatabase } from './db/client.js';

const env = loadEnv();
const { db, pool } = createDatabase(env.DATABASE_URL);

const { app, services } = createAppWithServices({
  db,
  jwtSecret: env.JWT_SECRET,
  jwtExpiresIn: env.JWT_EXPIRES_IN,
  corsOrigin: env.CORS_ORIGIN,
  orderSimulatorStepSeconds: env.ORDER_SIMULATOR_STEP_SECONDS,
});

services.orderSimulator.start();

const server = app.listen(env.API_PORT, () => {
  console.log(`Twiggy API listening on http://localhost:${env.API_PORT}`);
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
