// Business rules of the real restaurant (docs/contexto/NEGOCIO.md).

/** Near deliveries (up to 800 m) are made by Kaonashi for a fixed fee. */
export const NEAR_DELIVERY_FEE_MINOR = 2000;
export const NEAR_DELIVERY_RADIUS_M = 800;
/** Farther deliveries go through Uber Envíos: priced in that app, never cash. */
export const FAR_DELIVERY_PROVIDER = 'Uber Envíos';

/** Card payments carry a 4 % adjustment ("para mantener el equilibrio de nuestra experiencia"). */
export const CARD_ADJUSTMENT_BPS = 400;

/** The 4 % applies to what is charged before the voluntary tip. */
export function cardAdjustmentMinor(totalBeforeTipMinor: number): number {
  return Math.round((Math.max(0, totalBeforeTipMinor) * CARD_ADJUSTMENT_BPS) / 10000);
}
