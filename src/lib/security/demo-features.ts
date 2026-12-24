// Demo-only features: the customer's one-time code shown on screen, the simulated Google sign-in, the audit
// "tamper" demo and the simulated payment gateway. Locally they follow DEMO_MODE as before. On Vercel (production or preview), DEMO_MODE alone is
// not enough: they also need SEED_PROFILE=demo-academico, so a deployment on real data never shows them.
import { getEnv } from '../env';

export interface DemoFeatureInputs {
  demoMode: boolean;
  vercelEnv: string | undefined;
  seedProfile: string | undefined;
}

/** Pure rule, for tests. */
export function demoFeaturesAllowed({ demoMode, vercelEnv, seedProfile }: DemoFeatureInputs): boolean {
  if (!demoMode) return false;
  const onVercel = vercelEnv === 'production' || vercelEnv === 'preview';
  return !onVercel || seedProfile === 'demo-academico';
}

/** The rule applied to the current environment. */
export function demoFeaturesOn(): boolean {
  const env = getEnv();
  return demoFeaturesAllowed({ demoMode: env.DEMO_MODE, vercelEnv: process.env.VERCEL_ENV, seedProfile: env.SEED_PROFILE });
}
