import { z } from 'zod';

const envSchema = z.object({
  APP_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  DEMO_MODE: z.preprocess((val) => {
    if (typeof val === 'string') return val === 'true' || val === '1';
    if (typeof val === 'boolean') return val;
    return process.env.APP_ENV !== 'production';
  }, z.boolean()).default(true),
  DATA_BACKEND: z.enum(['auto', 'firestore', 'memory']).default('auto'),
  // Postgres connection string. Vercel's Neon integration injects DATABASE_URL (or POSTGRES_URL).
  DATABASE_URL: z.string().optional(),
  // Local PGlite directory when DATABASE_URL is absent ('memory' = do not persist).
  PGLITE_DIR: z.string().default('.data/pglite'),
  // Google Identity Services OAuth client id (public). Without it Google sign-in is simulated in demo mode.
  GOOGLE_CLIENT_ID: z.string().optional(),
  // Transactional e-mail through Resend. Without it the one-time code is shown in a SIMULATED mailbox.
  RESEND_API_KEY: z.string().optional(),
  // Gmail as sender (no own domain needed): your Gmail address + a 16-character App Password.
  GMAIL_USER: z.string().optional(),
  GMAIL_APP_PASSWORD: z.string().optional(),
  // Any other SMTP server (Outlook, Zoho, Brevo, your host...). Used when GMAIL_* is not set.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  EMAIL_FROM: z.string().default('Kaonashi <onboarding@resend.dev>'),
  // Contact address shown on /legal/privacy and /legal/terms.
  PRIVACY_CONTACT_EMAIL: z.string().optional(),
  // Size of the generated demo history (days). Larger = more "big data", slower first seed.
  SEED_DAYS: z.coerce.number().int().min(7).max(365).default(120),
  // What the database starts with. 'kaonashi' (default): the real menu, branch and settings, no invented orders.
  // 'demo-academico': the generated history used for the academic presentation and the verification scripts.
  SEED_PROFILE: z.enum(['kaonashi', 'demo-academico']).default('kaonashi'),
  // Tenant of this deployment. Taken from the server configuration, never from the browser.
  RESTAURANT_ID: z.string().regex(/^[a-z0-9-]{2,40}$/).default('kaonashi'),
  // simulated = development/tests only; manual = documents issued in Vector POS, number typed at the till.
  // Default: manual in production, simulated elsewhere.
  INVOICING_PROVIDER: z.enum(['simulated', 'manual']).optional(),
  PAYROLL_PROVIDER: z.enum(['simulated', 'none']).optional(),
  APP_BASE_URL: z.string().default('http://localhost:3000'),
  ALLOWED_ORIGINS: z.string().default('http://localhost:3000'),
  SESSION_SECRET: z.string().default('kaonashi_dev_session_secret_at_least_64_bytes_long_for_hs256_security_token_signing_key_321'),
  QR_HMAC_SECRET: z.string().default('kaonashi_dev_qr_hmac_secret_key_32_bytes_random_salt_v1'),
  WEBHOOK_HMAC_SECRET: z.string().default('kaonashi_dev_webhook_hmac_secret_key_12345'),
  OTP_PEPPER: z.string().default('kaonashi_dev_otp_pepper_salt_98765'),
  CRON_SECRET: z.string().default('kaonashi_dev_cron_secret_tick_key'),
  EMBEDDED_PREVIEW: z.preprocess((val) => {
    if (val === 'true' || val === true) return true;
    if (val === 'false' || val === false) return false;
    return 'auto';
  }, z.union([z.boolean(), z.literal('auto')])).default('auto'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  STRIPE_SECRET_KEY: z.string().optional(),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_API_KEY: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: z.string().optional(),
  NEXT_PUBLIC_FIREBASE_APP_ID: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

export function getEnv(): Env {
  if (cachedEnv) return cachedEnv;
  const raw: Record<string, string | undefined> = { ...process.env };
  if (!raw.DATABASE_URL && raw.POSTGRES_URL) raw.DATABASE_URL = raw.POSTGRES_URL;
  for (const k of Object.keys(raw)) if (raw[k] === '') delete raw[k];
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn('⚠️ Environment variable parsing issues, falling back to defaults:', parsed.error.format());
    cachedEnv = envSchema.parse({});
  } else {
    cachedEnv = parsed.data;
  }
  if (cachedEnv.APP_ENV === 'production') {
    const missing = ['SESSION_SECRET', 'QR_HMAC_SECRET', 'OTP_PEPPER'].filter((k) => !process.env[k]);
    if (missing.length) {
      throw new Error(`APP_ENV=production requires these secrets: ${missing.join(', ')}`);
    }
    if (!cachedEnv.DATABASE_URL) throw new Error('APP_ENV=production requires DATABASE_URL');
    // The generated demo history must never land in the restaurant's real database.
    if (cachedEnv.SEED_PROFILE === 'demo-academico') {
      throw new Error(
        'APP_ENV=production cannot use SEED_PROFILE=demo-academico: the academic demo runs with APP_ENV=staging in its own project (docs/GUIA_KAONASHI_EXPO.md)'
      );
    }
  }
  return cachedEnv;
}

/** Forget the parsed environment (used after dev secrets are loaded from the database). */
export function resetEnvCache() {
  cachedEnv = null;
}
