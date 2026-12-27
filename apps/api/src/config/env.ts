import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';

// Load workspace root .env first, then local .env if present
loadDotenv({ path: resolve(import.meta.dirname, '../../../../.env') });
loadDotenv();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().optional(),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters')
    .default('dev-insecure-jwt-secret-change-me'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  ORDER_SIMULATOR_STEP_SECONDS: z.coerce.number().int().positive().default(15),
});

export type AppEnv = Omit<z.infer<typeof EnvSchema>, 'PORT'> & { API_PORT: number };

export function loadEnv(): AppEnv {
  const parsed = EnvSchema.parse(process.env);
  return {
    NODE_ENV: parsed.NODE_ENV,
    API_PORT: parsed.PORT ?? parsed.API_PORT,
    DATABASE_URL: parsed.DATABASE_URL,
    JWT_SECRET: parsed.JWT_SECRET,
    JWT_EXPIRES_IN: parsed.JWT_EXPIRES_IN,
    CORS_ORIGIN: parsed.CORS_ORIGIN,
    ORDER_SIMULATOR_STEP_SECONDS: parsed.ORDER_SIMULATOR_STEP_SECONDS,
  };
}
