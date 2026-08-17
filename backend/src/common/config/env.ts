import { z } from 'zod';

/** Validated environment. Fail fast at boot if misconfigured. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  // 'redis' = real Redis (Docker); 'memory' = in-process shim (no-Docker dev mode).
  REDIS_DRIVER: z.enum(['redis', 'memory']).default('redis'),
  SESSION_COOKIE_NAME: z.string().default('aurumfunded_session'),
  SESSION_TTL_DAYS: z.coerce.number().default(7),
  COOKIE_SECRET: z.string().min(8).default('dev-only-cookie-secret-change-me'),
  TOTP_ISSUER: z.string().default('Aurum Funded'),
  // Rate limiting (auth/checkout/payout endpoints).
  RATE_LIMIT_WINDOW_SEC: z.coerce.number().positive().default(60),
  RATE_LIMIT_MAX: z.coerce.number().positive().default(20),
  // Demo-first safety flags — real money / live data stay off until explicitly enabled.
  LIVE_PAYMENTS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  LIVE_PAYOUTS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Live CME futures data requires a licence + per-subscriber reporting — default off (synthetic feed).
  LIVE_MARKET_DATA: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  // Demo KES→USD rate (challenge fees may be entered in KES; sim accounts are USD).
  USD_KES_RATE: z.coerce.number().positive().default(130),
  // M-Pesa Daraja (optional; used only when LIVE_PAYMENTS=true and keys present) — Phase 4/5.
  MPESA_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
  MPESA_CONSUMER_KEY: z.string().optional(),
  MPESA_CONSUMER_SECRET: z.string().optional(),
  MPESA_SHORTCODE: z.string().optional(),
  MPESA_PASSKEY: z.string().optional(),
  MPESA_CALLBACK_BASE_URL: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
