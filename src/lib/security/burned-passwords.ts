// Burned demo passwords. These five were published in the repository (README, setup guide and the git
// history, which is not rewritten), so they must never work on a real deployment. They stay as the local
// defaults: `npm run dev`, the verification scripts and the tests run against a local database.

/** Default password of each demo staff role (local only). The single place the seed reads them from. */
export const DEMO_PASSWORDS = {
  sysmaster: 'KaonashiMaster2026!',
  kitchen_manager: 'ItamaeKitchen2026!',
  marketing_manager: 'BtlMarketing2026!',
  ops_subadmin: 'OpsLogistics2026!',
  reception: 'HostReception2026!',
} as const;

const BURNED: ReadonlySet<string> = new Set(Object.values(DEMO_PASSWORDS));

/** Whether a typed password is one of the published demo passwords. */
export const isBurnedPassword = (password: string) => BURNED.has(password);

/** Vercel production and preview deployments are real: they use the real database. Local runs and `vercel dev` are not. */
export const isRealDeployment = (vercelEnv: string | undefined = process.env.VERCEL_ENV) =>
  vercelEnv === 'production' || vercelEnv === 'preview';

/** Same minimum as a staff password changed in the app (/auth/change-password). */
export const MIN_DEPLOYMENT_PASSWORD = 12;

const VARIABLES = ['ENV_MASTER_SEED', 'DEMO_STAFF_PASSWORD'] as const;

/**
 * On a real deployment (VERCEL_ENV production or preview) the staff passwords must come from the environment:
 * both variables set, long enough and none of them a burned demo password. Otherwise the app refuses to start,
 * so it can never create accounts with the published passwords. Elsewhere it does nothing.
 */
export function assertDeploymentPasswords(env: Record<string, string | undefined> = process.env): void {
  if (!isRealDeployment(env.VERCEL_ENV)) return;
  const where = env.VERCEL_ENV === 'production' ? 'Production' : 'Preview';
  const problems: string[] = [];
  for (const name of VARIABLES) {
    const value = env[name];
    if (!value) problems.push(`falta ${name}`);
    else if (isBurnedPassword(value)) problems.push(`${name} es una de las contraseñas demo publicadas`);
    else if (value.length < MIN_DEPLOYMENT_PASSWORD) problems.push(`${name} tiene menos de ${MIN_DEPLOYMENT_PASSWORD} caracteres`);
  }
  if (problems.length) {
    throw new Error(
      `[kaonashi] No se puede arrancar en Vercel (${where}): ${problems.join('; ')}. ` +
        `Las contraseñas demo son públicas y no se aceptan en despliegues reales. ` +
        `Define ENV_MASTER_SEED y DEMO_STAFF_PASSWORD en Vercel → Settings → Environment Variables (${where}) y vuelve a desplegar.`
    );
  }
}
