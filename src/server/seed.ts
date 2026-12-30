// KAONASHI DEMO SEED + BIG-DATA HISTORY GENERATOR (§13)
// Deterministic (seeded PRNG) so charts are reproducible. Every generated record has isDemo: true.
// The BTL funnel is simulated session by session: a scan either drops off at some stage or becomes
// an attributed order, so funnel counts, revenue and ROAS are internally consistent.
import crypto from 'crypto';
import { getEnv } from '../lib/env';
import { audit } from './security';
import { getSeedData, defaultRestaurantSettings } from '../lib/data/seed-data';
import { hashPassword } from '../lib/security/password';
import { computeQrSignature } from '../lib/qr';
import type { Store } from './store';
import type {
  Campaign, Touchpoint, QrCode, Coupon, Order, OrderItem, ScanEvent, FunnelEvent, Lead, CouponClaim,
  CouponRedemption, Customer, InventoryItem, MenuItem, StatsDaily, CostEntry, DistributionLog,
  LoyaltyAccount, StaffUser,
} from '../lib/types';

export const SEED_VERSION = 'v3.1-kaonashi-2026-I';
const TZ_OFFSET_HOURS = 5; // America/Bogota is UTC-5 all year

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type SeedProfile = 'kaonashi' | 'demo-academico';
/** Collections whose documents carry restaurantId. Older documents get it on boot. */
const TENANT_COLLECTIONS = ['orders', 'menuItems', 'branches', 'reservations', 'inventoryItems', 'recipeLines'];
/** Real input that may arrive while a demo database is live; kept when switching to the real profile. */
const REAL_INPUT_COLLECTIONS = ['orders', 'reservations', 'leads', 'customers', 'payments', 'invoices', 'cashSessions', 'cashMovements', 'paymentIntents', 'gatewayRefunds', 'inventoryItems', 'recipeLines', 'inventoryMovements',
  'employees', 'shifts', 'shiftSwaps', 'timeEntries', 'kiosks', 'laborParams', 'holidays', 'holidayYears',
  'payrollParams', 'payrollPeriods', 'payrollNovelties', 'payrollSettings', 'terminationDrafts'];

/**
 * What boot may do with the database it finds. In production it may only seed an EMPTY database:
 * whatever is stored stays, even if SEED_VERSION or SEED_PROFILE changed (a real restaurant's
 * orders must never disappear because of a deploy). Menu changes go through the panel or an
 * explicit migration, never through a new SEED_VERSION.
 */
export type DecisionSemilla = 'sembrar' | 'conservar' | 'reemplazar' | 'conservar-produccion';

export function decidirSemilla(
  appEnv: string,
  deseado: SeedProfile,
  guardado: { profile: SeedProfile; version?: string } | null
): DecisionSemilla {
  if (!guardado) return 'sembrar';
  if (guardado.profile === 'kaonashi') return 'conservar';
  if (deseado === 'demo-academico' && guardado.version === SEED_VERSION) return 'conservar';
  if (appEnv === 'production') return 'conservar-produccion';
  return 'reemplazar';
}

/** `opciones.appEnv` exists for tests; the server always uses APP_ENV. */
export async function ensureSeeded(store: Store, opciones: { appEnv?: string } = {}): Promise<void> {
  const env = getEnv();
  const appEnv = opciones.appEnv ?? env.APP_ENV;
  const profile: SeedProfile = env.SEED_PROFILE;
  const db = await store.db();
  const meta = await db.query(`SELECT value FROM system_meta WHERE key = 'seed_version'`);
  if (meta.rows[0]) {
    const raw = meta.rows[0].value;
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw || {};
    const stored: SeedProfile = v.profile || (v.demo === false ? 'kaonashi' : 'demo-academico');

    if (stored === 'kaonashi') {
      // Real data is never wiped automatically, whatever the configuration says.
      if (profile !== 'kaonashi') console.warn('[seed] SEED_PROFILE=demo-academico ignored: this database holds real data');
      await ensureBase(store, env.RESTAURANT_ID);
      if (v.version !== SEED_VERSION) await writeMeta(db, 'kaonashi', v.at);
      return;
    }
    if (profile === 'demo-academico' && v.version === SEED_VERSION) {
      await ensureBase(store, env.RESTAURANT_ID);
      return;
    }
    if (decidirSemilla(appEnv, profile, { profile: stored, version: v.version }) === 'conservar-produccion') {
      // Production never wipes or reseeds on its own: keep everything and say why in the logs.
      console.error(
        `[seed] APP_ENV=production: the stored data (${stored}, ${v.version}) does not match ${profile} / ${SEED_VERSION}. ` +
          'Nothing was deleted or reseeded. Change the menu from the panel or with an explicit migration.'
      );
      await ensureBase(store, env.RESTAURANT_ID);
      return;
    }
    const seededAt: string | undefined = v.at;
    console.log(`[seed] replacing demo data (${v.version}) with profile ${profile}`);
    await db.tx(async (q) => {
      await q(`SELECT pg_advisory_xact_lock(4242)`);
      if (profile === 'kaonashi' && seededAt) {
        // Anything a real person created after the demo was generated stays (orders, reservations, leads, sign-ups).
        await q(
          `DELETE FROM docs WHERE NOT (collection = ANY($1::text[]) AND data->>'createdAt' > $2 AND coalesce(data->>'isDemo', 'false') <> 'true')`,
          [REAL_INPUT_COLLECTIONS, seededAt]
        );
      } else {
        await q(`DELETE FROM docs`);
      }
      await q(`DELETE FROM system_meta WHERE key = 'seed_version'`);
      await q(`DELETE FROM sessions WHERE kind = 'customer'`);
    });
  }

  await db.tx(async (q) => {
    // Serialize concurrent cold starts: only one instance seeds.
    await q(`SELECT pg_advisory_xact_lock(4242)`);
    const again = await q(`SELECT value FROM system_meta WHERE key = 'seed_version'`);
    if (again.rows[0]) return;
    const started = Date.now();
    console.log(`[seed] generating ${profile === 'demo-academico' ? `${env.SEED_DAYS}-day demo history` : 'Kaonashi base data (menu, branch, settings)'}...`);
    await writeSeed(store, q, profile === 'demo-academico', env.SEED_DAYS);
    await writeMeta({ query: q } as any, profile);
    console.log(`[seed] done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  });
  await ensureBase(store, env.RESTAURANT_ID);
}

async function writeMeta(db: { query: (sql: string, p?: unknown[]) => Promise<any> }, profile: SeedProfile, at?: string) {
  await db.query(
    `INSERT INTO system_meta (key, value) VALUES ('seed_version', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [JSON.stringify({ version: SEED_VERSION, at: at || new Date().toISOString(), demo: profile === 'demo-academico', profile })]
  );
}

/** Idempotent: the settings document exists and every tenant document carries restaurantId. */
export async function ensureBase(store: Store, restaurantId: string): Promise<void> {
  if (!(await store.restaurantSettings.get(restaurantId))) {
    await store.restaurantSettings.insertMany([defaultRestaurantSettings(restaurantId)]);
  }
  await store.sql(
    `UPDATE docs SET data = data || jsonb_build_object('restaurantId', $1::text)
     WHERE collection = ANY($2::text[]) AND NOT (data ? 'restaurantId')`,
    [restaurantId, TENANT_COLLECTIONS]
  );
  await markMochiRitualNuts(store);
}

/** Rituals that include mochis: «Mochis (4 u)» declares tree nuts, so they must too until the kitchen confirms otherwise. */
export const MOCHI_RITUALS = ['combo_totoro_alitas', 'combo_banquete_porco', 'combo_ritual_kodama'];

/**
 * One-time data fix for menus stored before the rituals declared tree nuts (the seed never rewrites a live menu).
 * Runs once per database: if the kitchen later says otherwise and the mark is removed, it is not put back.
 */
export async function markMochiRitualNuts(store: Store): Promise<void> {
  const key = 'migration_mochi_ritual_nuts';
  const db = await store.db();
  if ((await db.query(`SELECT 1 FROM system_meta WHERE key = $1`, [key])).rows[0]) return;
  const changed: string[] = await store.tx(async (q) => {
    const first = await q(`INSERT INTO system_meta (key, value) VALUES ($1, to_jsonb(now()::text)) ON CONFLICT (key) DO NOTHING RETURNING key`, [key]);
    if (!first.rows[0]) return [];
    const r = await q(
      `UPDATE docs SET data = jsonb_set(data, '{allergens}', COALESCE(data->'allergens', '[]'::jsonb) || '["tree nuts"]'::jsonb)
       WHERE collection = 'menuItems' AND id = ANY($1::text[]) AND NOT COALESCE(data->'allergens', '[]'::jsonb) ? 'tree nuts' RETURNING id`,
      [MOCHI_RITUALS]
    );
    return r.rows.map((x: any) => x.id);
  });
  if (changed.length) await audit(store, { actor: 'system', role: 'system', action: 'menu.allergens', resource: 'menuItems', outcome: 'success', details: { added: 'tree nuts', dishes: changed } });
}

export async function resetDemoData(store: Store): Promise<void> {
  const db = await store.db();
  await db.tx(async (q) => {
    await q(`DELETE FROM docs`);
    await q(`DELETE FROM system_meta WHERE key = 'seed_version'`);
    await q(`DELETE FROM sessions WHERE kind = 'customer'`);
  });
  await ensureSeeded(store);
}

const FIRST = ['Valentina', 'Santiago', 'Mariana', 'Sebastián', 'Isabella', 'Mateo', 'Camila', 'Nicolás', 'Sofía', 'Samuel', 'Daniela', 'Alejandro', 'Gabriela', 'Juan', 'Laura', 'Andrés', 'Paula', 'Felipe', 'Natalia', 'Tomás', 'Carolina', 'David', 'Ana', 'Kenji', 'Yuki', 'Hana', 'Diego', 'Lucía', 'Martín', 'Sara'];
const LAST = ['Gómez', 'Rodríguez', 'Martínez', 'López', 'García', 'Hernández', 'Ramírez', 'Torres', 'Moreno', 'Vargas', 'Rojas', 'Castro', 'Ortiz', 'Suárez', 'Restrepo', 'Ospina', 'Cárdenas', 'Mejía', 'Tanaka', 'Sato', 'Jaramillo', 'Salazar', 'Pardo', 'Duarte'];

function ascii(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

async function writeSeed(store: Store, q: any, demo: boolean, days: number) {
  const base = getSeedData();
  const env = getEnv();
  const rand = mulberry32(20261105);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const weighted = <T,>(items: [T, number][]) => {
    const total = items.reduce((a, [, w]) => a + w, 0);
    let r = rand() * total;
    for (const [v, w] of items) {
      if ((r -= w) <= 0) return v;
    }
    return items[items.length - 1][0];
  };
  const now = new Date();
  const dayMs = 86400000;
  const iso = (d: Date | number) => new Date(d).toISOString();
  const localDayStartUtc = (offsetDays: number) => {
    const d = new Date(now.getTime() - TZ_OFFSET_HOURS * 3600000);
    d.setUTCHours(0, 0, 0, 0);
    return d.getTime() + TZ_OFFSET_HOURS * 3600000 - offsetDays * dayMs;
  };

  // ---------------- Staff ----------------
  let staff: StaffUser[] = base.staffUsers.map((u: any) => ({
    mfaRequired: false, googleLoginEnabled: false, createdAt: iso(now), updatedAt: iso(now), ...u,
  }));
  // Passwords: the README demo passwords are replaced by ENV_MASTER_SEED (sysmaster) and DEMO_STAFF_PASSWORD
  // (other roles) when set. With the real profile those accounts must change their password on first login.
  const realProfile = !demo;
  const master = process.env.ENV_MASTER_SEED;
  const others = process.env.DEMO_STAFF_PASSWORD;
  // A hosted deployment never keeps the passwords published in the README.
  const hosted = env.APP_ENV === 'production' || !!process.env.VERCEL;
  if (realProfile && hosted && !master) throw new Error('ENV_MASTER_SEED is required for the real profile on a hosted deployment');
  staff = staff
    .filter((u) => !realProfile || !hosted || u.role === 'sysmaster' || others)
    .map((u) => {
      const pw = u.role === 'sysmaster' ? master : others;
      if (!pw) return u;
      const h = hashPassword(pw);
      return { ...u, passwordHash: h.hash, salt: h.salt, ...(realProfile ? { mustChangePassword: true } : {}) };
    });
  await store.staffUsers.insertMany(staff, q);
  await store.branches.insertMany(base.branches as any, q);
  await store.menuItems.insertMany(base.menuItems as MenuItem[], q);

  if (!demo) return;

  const menu = base.menuItems as MenuItem[];

  // ---------------- Campaigns (dates relative to today) ----------------
  const campaignWindows: Record<string, [number, number]> = {
    camp_entregas: [Math.round(days * 0.75), -120],
    camp_ritmo: [days - 2, -240],
    camp_carta: [days - 2, -240],
    camp_vecinos: [Math.round(days * 0.6), 30], // ended a month ago: demonstrates the expired fallback
  };
  const campaigns: Campaign[] = (base.campaigns as Campaign[]).map((c) => {
    const [startAgo, endAgo] = campaignWindows[c.id] || [days, -30];
    return {
      ...c,
      startDate: iso(localDayStartUtc(startAgo)),
      endDate: iso(localDayStartUtc(endAgo) + dayMs - 1000),
      status: endAgo > 0 ? 'ended' : 'active',
      targetCostPerOrder: c.targetCostPerOrder || 5000,
      floorCostPerOrder: c.floorCostPerOrder || 12000,
    };
  });
  const campById = Object.fromEntries(campaigns.map((c) => [c.id, c]));

  // Touchpoints: quality = landing→order multiplier; volume = scans/day when active.
  // The order matters: the first active landing QR is the one `npm run verify` scans.
  const tpSpecs: { id: string; campaignId: string; type: any; label: string; location: string; units: number; unitCost: number; volume: number; quality: number; table?: string; impressions?: number }[] = [
    { id: 'tp_caja_entrega', campaignId: 'camp_entregas', type: 'takeaway_box', label: 'Tarjeta en la bolsa de entrega', location: 'Entregas Kaonashi', units: 1500, unitCost: 250, volume: 4, quality: 1.6 },
    { id: 'tp_recibo', campaignId: 'camp_entregas', type: 'receipt_insert', label: 'Nota en la cuenta', location: 'Caja del local', units: 1000, unitCost: 120, volume: 2, quality: 1.2 },
    { id: 'tp_ritmo_puerta', campaignId: 'camp_ritmo', type: 'window_sticker', label: 'QR de horario en la puerta', location: 'Entrada del local', units: 2, unitCost: 35000, volume: 5, quality: 0.7, impressions: 6000 },
    { id: 'tp_ritmo_ig', campaignId: 'camp_ritmo', type: 'digital_screen', label: 'QR de horario en historias', location: 'Instagram @kaonashi_co', units: 1, unitCost: 0, volume: 3, quality: 0.5, impressions: 9000 },
    { id: 'tp_mesa_04', campaignId: 'camp_carta', type: 'table_tent', label: 'Carta QR en las mesas', location: 'Salón', units: 10, unitCost: 18000, volume: 9, quality: 1.7, table: '4', impressions: 7000 },
    { id: 'tp_flyer_vecinos', campaignId: 'camp_vecinos', type: 'flyer', label: 'Flyer en conjuntos cercanos (≤800 m)', location: 'Alrededores del local', units: 1500, unitCost: 220, volume: 7, quality: 0.9 },
  ];
  const touchpoints: Touchpoint[] = [];
  const qrCodes: QrCode[] = [];
  const baseQr = Object.fromEntries((base.qrCodes as QrCode[]).map((qq) => [qq.touchpointId, qq]));
  tpSpecs.forEach((t, i) => {
    const camp = campById[t.campaignId];
    touchpoints.push({
      id: t.id, campaignId: t.campaignId, type: t.type, label: t.label, location: t.location,
      unitsPrinted: t.units, unitCostMinor: t.unitCost, branchId: 'branch_central',
      unitsDistributed: 0, qrMode: 'shared', impressionsEstimate: t.impressions,
      createdAt: camp.startDate, updatedAt: camp.startDate,
    } as any);
    const existing = baseQr[t.id];
    const shortCode = existing?.shortCode || `${t.type.slice(0, 2).toUpperCase()}${String(1000 + i * 7).padStart(4, '0')}KN`.slice(0, 8).toUpperCase();
    qrCodes.push({
      id: existing?.id || `qr_${t.id.slice(3)}`,
      shortCode,
      touchpointId: t.id,
      campaignId: t.campaignId,
      destination: existing?.destination || (t.type === 'table_tent' ? '/menu' : camp.id === 'camp_ritmo' ? '/?ver=horario' : `/c/${camp.slug}`),
      fallbackDestination: camp.fallbackDestination || '/menu?from=expired',
      signature: computeQrSignature(shortCode, t.id),
      utm: { source: t.type, medium: 'qr', campaign: camp.slug, content: ascii(t.label).replace(/\s+/g, '_') },
      validFrom: camp.startDate,
      validTo: camp.endDate,
      maxScans: 100000,
      scansCount: 0,
      status: 'active',
      tableNumber: t.table,
      design: { fgColor: '#1A0F0D', bgColor: '#F6E7CF', hasLogo: true, dots: true },
      createdAt: camp.startDate,
      updatedAt: camp.startDate,
    } as any);
  });
  const qrByTp = Object.fromEntries(qrCodes.map((qq) => [qq.touchpointId, qq]));

  const coupons: Coupon[] = (base.coupons as Coupon[]).map((c) => {
    const camp = c.campaignId ? campById[c.campaignId] : undefined;
    return { ...c, redeemedCount: 0, totalCap: Math.max(c.totalCap, 5000), validFrom: camp?.startDate || c.validFrom, validTo: camp?.endDate || c.validTo };
  });
  const couponByCamp = Object.fromEntries(coupons.filter((c) => c.campaignId).map((c) => [c.campaignId!, c]));
  const welcomeTea: Coupon = {
    id: 'coup_test_cap', code: 'CAP5-TEST', type: 'fixed', value: 10000, minSubtotalMinor: 0, perCustomerLimit: 99, totalCap: 5,
    redeemedCount: 0, validFrom: iso(localDayStartUtc(days)), validTo: iso(now.getTime() + 365 * dayMs), channels: ['online', 'in_person'],
    orderTypes: ['dine_in', 'takeaway', 'delivery'], stackable: false, stacksWithLoyalty: false, firstOrderOnly: false, requiresLead: false, status: 'active',
  } as any;
  coupons.push(welcomeTea);

  // ---------------- Customers ----------------
  const customers: (Customer & { _w: number })[] = [];
  const nCustomers = Math.round(days * 7);
  for (let i = 0; i < nCustomers; i++) {
    const f = pick(FIRST), l = pick(LAST);
    const w = Math.exp((rand() + rand() + rand() - 1.5) * 2.2); // log-normal-ish purchase intensity
    customers.push({
      id: `cust_${i.toString(36).padStart(4, '0')}`,
      emailNormalized: `${ascii(f)}.${ascii(l)}${i}@example.com`,
      phoneNormalized: `+57300${String(1000000 + i).slice(-7)}`,
      name: `${f} ${l}`,
      authProviders: ['email_code'],
      locale: rand() < 0.88 ? 'es' : rand() < 0.6 ? 'en' : 'ja',
      displayCurrency: 'COP',
      createdAt: '', updatedAt: '',
      isDemo: true,
      _w: w,
    } as any);
  }
  // Keep the base demo customer (Mia)
  for (const c of base.customers as Customer[]) customers.push({ ...c, _w: 6, isDemo: true } as any);
  const custCum: number[] = [];
  customers.reduce((acc, c, i) => (custCum[i] = acc + c._w), 0);
  const totalW = custCum[custCum.length - 1];
  const pickCustomer = () => {
    const r = rand() * totalW;
    let lo = 0, hi = custCum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (custCum[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    return customers[lo];
  };

  // ---------------- Order generator ----------------
  const catWeight: Record<string, number> = { ramen: 34, sushi: 20, starters: 16, specials: 14, sharing: 9, desserts: 10, drinks: 30 };
  const visible = menu.filter((m) => !m.secret);
  const itemWeights: [MenuItem, number][] = visible.map((m) => {
    const sameCat = visible.filter((x) => x.category === m.category).length;
    // Mild per-dish skew so the BCG matrix has stars and dogs.
    const skew = 0.4 + ((m.id.charCodeAt(5) * 7 + m.id.length * 13) % 17) / 10;
    const retail = m.id.startsWith('retail_') ? 0.15 : 1;
    return [m, (catWeight[m.category] / sameCat) * skew * retail];
  });
  const stationOf = (m: MenuItem): OrderItem['station'] =>
    m.category === 'drinks' || m.category === 'desserts' ? 'drinks' : m.category === 'sushi' ? 'sushi' : 'kitchen';
  // A plausible choice for every required group (protein, broth heat, tempura or classic, fillings...).
  const chooseModifiers = (m: MenuItem) => {
    const out: { id: string; name: string; priceMinor: number }[] = [];
    for (const g of m.modifierGroups || []) {
      const opts = (m.modifiers || []).filter((x) => x.group === g.id);
      if (!opts.length || g.min === 0) continue;
      const n = Math.min(opts.length, g.max > 1 && rand() < 0.6 ? 2 : 1);
      const pool = [...opts];
      for (let k = 0; k < n; k++) {
        const o = pool.splice(Math.floor(rand() * pool.length), 1)[0];
        out.push({ id: o.id, name: o.name, priceMinor: o.priceMinor });
      }
    }
    return out;
  };

  const orders: Order[] = [];
  let orderSeq = 1000;
  const firstOrderAt: Record<string, string> = {};

  function makeOrder(at: number, opts: { coupon?: Coupon; attribution?: any; customer?: (Customer & { _w: number }) | null; status?: any; familyBias?: boolean }): Order {
    const isWeekend = [0, 6].includes(new Date(at - TZ_OFFSET_HOURS * 3600000).getUTCDay());
    const nItems = weighted<number>([[1, 14], [2, 32], [3, 28], [4, 16], [5, 10]]);
    const lines = new Map<string, { m: MenuItem; qty: number; mods: { id: string; name: string; priceMinor: number }[] }>();
    for (let k = 0; k < nItems; k++) {
      let m = weighted(itemWeights);
      // Weekends and table-QR visits lean towards the shared rituals (families, groups).
      if ((opts.familyBias || isWeekend) && k === 0 && rand() < 0.35) m = pick(visible.filter((x) => x.category === 'sharing'));
      const mods = chooseModifiers(m);
      const key = `${m.id}|${mods.map((x) => x.id).join(',')}`;
      const ex = lines.get(key);
      if (ex) ex.qty += 1;
      else lines.set(key, { m, qty: m.category === 'drinks' || m.category === 'ramen' ? (rand() < 0.4 ? 2 : 1) : 1, mods });
    }
    const items: OrderItem[] = [...lines.values()].map(({ m, qty, mods }) => ({
      menuItemId: m.id, name: m.names.es, priceMinor: m.price + mods.reduce((a, x) => a + x.priceMinor, 0), qty, discountMinor: 0, station: stationOf(m),
      ...(mods.length ? { selectedModifiers: mods } : {}),
    }));
    const subtotal = items.reduce((a, it) => a + it.priceMinor * it.qty, 0);
    let discount = 0;
    const c = opts.coupon;
    if (c && subtotal >= (c.minSubtotalMinor || 0)) {
      if (c.type === 'percent') discount = Math.round((subtotal * c.value) / 10000);
      else if (c.type === 'fixed') discount = Math.min(c.value, subtotal);
      else if (c.type === 'free_item' && c.freeItemId) {
        const fm = menu.find((x) => x.id === c.freeItemId)!;
        items.push({ menuItemId: fm.id, name: fm.names.es, priceMinor: fm.price, qty: 1, discountMinor: fm.price, station: stationOf(fm) });
        discount = fm.price;
      }
      if (discount && c.type !== 'free_item') {
        let left = discount;
        items.forEach((it, idx) => {
          const share = idx === items.length - 1 ? left : Math.round((discount * it.priceMinor * it.qty) / subtotal);
          it.discountMinor = Math.min(share, it.priceMinor * it.qty);
          left -= it.discountMinor;
        });
      }
    }
    const gross = items.reduce((a, it) => a + it.priceMinor * it.qty, 0);
    const net = gross - discount;
    const type = weighted<Order['type']>([['dine_in', 52], ['takeaway', 14], ['delivery', 34]]);
    const tip = type === 'dine_in' ? Math.round(net * weighted([[0, 3], [0.1, 7]])) : 0;
    // Near deliveries (≤800 m) carry the $2.000 fee; farther ones go through Uber Envíos, paid in the app.
    const delivery = type === 'delivery' && rand() < 0.6 ? 2000 : 0;
    const tax = Math.round(net - net / (1 + taxRate));
    const cust = opts.customer === undefined ? (rand() < 0.72 ? pickCustomer() : null) : opts.customer;
    const createdAt = iso(at);
    if (cust && (!firstOrderAt[cust.id] || firstOrderAt[cust.id] > createdAt)) firstOrderAt[cust.id] = createdAt;
    const status = opts.status || (rand() < 0.03 ? 'cancelled' : type === 'delivery' ? 'delivered' : 'completed');
    const prep = 14 + Math.round(rand() * 18 + items.length * 2); // calidad, no velocidad
    orderSeq += 1;
    return {
      id: `ord_${orderSeq.toString(36)}_${Math.floor(rand() * 1e6).toString(36)}`,
      orderNumber: `KNS-${orderSeq}`,
      token: `tok_${crypto.randomBytes(12).toString('hex')}`,
      branchId: 'branch_central',
      customerId: cust?.id,
      source: 'online',
      type,
      tableNumber: type === 'dine_in' ? String(1 + Math.floor(rand() * 8)) : undefined,
      tableSource: type === 'dine_in' ? (rand() < 0.6 ? 'signed_qr' : 'manual') : 'none',
      guestInfo: cust
        ? { name: cust.name, phone: cust.phoneNormalized || '', email: cust.emailNormalized }
        : { name: pick(FIRST), phone: `+57310${String(Math.floor(rand() * 1e7)).padStart(7, '0')}`, email: '' },
      items,
      subtotalMinor: gross,
      discountMinor: discount,
      appliedCouponCode: discount ? c?.code : undefined,
      deliveryFeeMinor: delivery,
      serviceChargeMinor: 0,
      taxMinor: tax,
      tipMinor: tip,
      totalMinor: net + delivery + tip,
      currencyCharged: 'COP',
      pointsEarned: Math.floor(net / 1000) * 10,
      status,
      paymentStatus: status === 'cancelled' ? 'refunded' : 'paid',
      paymentMethod: rand() < 0.35 ? 'stripe' : 'pay_at_venue',
      attribution: opts.attribution || { first: null, last: null, model: 'last_touch', windowDays: 7, matchedBy: 'none', touchAgeHours: 0 },
      statusHistory: [
        { status: 'received', timestamp: createdAt },
        { status: status === 'cancelled' ? 'cancelled' : 'completed', timestamp: iso(at + prep * 60000) },
      ],
      stationTickets: [],
      prepMinutes: prep,
      createdAt,
      updatedAt: iso(at + prep * 60000),
      isDemo: true,
    } as any;
  }

  // Organic demand follows the Maps schedule: Mon–Fri 17–21h, Sat 13–21h, Sun 13–20h.
  // A small family restaurant: ~20 orders on a quiet weekday, ~45 on a Saturday.
  const weekdayHours: [number, number][] = [[17, 6], [18, 11], [19, 14], [20, 9]];
  const satHours: [number, number][] = [[13, 8], [14, 9], [15, 5], [16, 4], [17, 6], [18, 10], [19, 12], [20, 8]];
  const sunHours: [number, number][] = [[13, 10], [14, 11], [15, 7], [16, 5], [17, 6], [18, 8], [19, 6]];
  const taxRate = (base.branches[0] as any).taxRate ?? 0;
  for (let d = days; d >= 0; d--) {
    const dayStart = localDayStartUtc(d);
    const dow = new Date(dayStart - TZ_OFFSET_HOURS * 3600000).getUTCDay();
    const dowFactor = [1.6, 0.75, 0.8, 0.85, 1.0, 1.35, 1.9][dow];
    const trend = 1 + ((days - d) / days) * 0.15;
    const n = Math.round(24 * dowFactor * trend * (0.85 + rand() * 0.3));
    const hours = dow === 6 ? satHours : dow === 0 ? sunHours : weekdayHours;
    for (let k = 0; k < n; k++) {
      const h = weighted(hours);
      const at = dayStart + h * 3600000 + Math.floor(rand() * 3600000);
      if (at > now.getTime() - 20 * 60000) continue; // today: only orders already finished
      orders.push(makeOrder(at, {}));
    }
  }

  // ---------------- BTL scan sessions → funnel → attributed orders ----------------
  const scans: ScanEvent[] = [];
  const funnel: FunnelEvent[] = [];
  const leads: Lead[] = [];
  const claims: CouponClaim[] = [];
  const redemptions: CouponRedemption[] = [];
  const stats = new Map<string, StatsDaily>();
  const devices: [ScanEvent['deviceClass'], number][] = [['mobile', 92], ['tablet', 5], ['desktop', 3]];
  const statKey = (branchId: string, campaignId: string, tpId: string, date: string) => `${branchId}_${campaignId}_${tpId}_${date}`;
  const bump = (branchId: string, campaignId: string, tpId: string, atIso: string, field: keyof StatsDaily, by = 1) => {
    const local = new Date(new Date(atIso).getTime() - TZ_OFFSET_HOURS * 3600000).toISOString().slice(0, 10);
    const id = statKey(branchId, campaignId, tpId, local);
    let s = stats.get(id);
    if (!s) {
      s = { id, branchId, campaignId, touchpointId: tpId, date: local, scans: 0, uniqueScans: 0, landingViews: 0, engaged: 0, leads: 0, claims: 0, addToCart: 0, checkoutStarted: 0, orders: 0, revenueMinor: 0, discountCostMinor: 0 } as StatsDaily;
      stats.set(id, s);
    }
    (s as any)[field] += by;
  };
  let evtN = 0;
  const ev = (sessionId: string, type: FunnelEvent['type'], at: number, campaignId: string, touchpointId: string, extra: Partial<FunnelEvent> = {}) => {
    funnel.push({
      id: `fe_${(evtN++).toString(36)}`, eventId: crypto.randomUUID(), sessionId, type, campaignId, touchpointId,
      timestamp: iso(at), source: ['scan', 'lead_captured', 'coupon_claimed', 'order_completed'].includes(type) ? 'server' : 'client', isDemo: true, ...extra,
    });
  };
  const scanHours: [number, number][] = [[10, 2], [12, 3], [13, 5], [14, 4], [15, 6], [16, 7], [17, 9], [18, 10], [19, 10], [20, 7], [21, 4]];
  const distByTp: Record<string, number> = {};

  for (const t of tpSpecs) {
    const camp = campById[t.campaignId];
    const qr = qrByTp[t.id];
    const coupon = couponByCamp[t.campaignId];
    const branchId = 'branch_central';
    const start = new Date(camp.startDate).getTime();
    const end = Math.min(new Date(camp.endDate).getTime(), now.getTime() - 3600000);
    for (let dayStart = localDayStartUtc(Math.ceil((now.getTime() - start) / dayMs)); dayStart < end; dayStart += dayMs) {
      if (dayStart + dayMs < start) continue;
      const dow = new Date(dayStart - TZ_OFFSET_HOURS * 3600000).getUTCDay();
      let f = 1;
      if (t.type === 'table_tent') f = [1.6, 0.7, 0.8, 0.8, 1.0, 1.3, 1.9][dow];
      if (t.type === 'flyer') f = [1.4, 0.8, 0.8, 0.9, 1.0, 1.1, 1.3][dow];
      const n = Math.round(t.volume * f * (0.7 + rand() * 0.6));
      for (let k = 0; k < n; k++) {
        const at = dayStart + weighted(scanHours) * 3600000 + Math.floor(rand() * 3600000);
        if (at > end) continue;
        const sessionId = `s_${t.id.slice(3, 9)}_${scans.length.toString(36)}`;
        const isUnique = rand() < 0.86;
        const device = weighted(devices);
        scans.push({
          id: `sc_${scans.length.toString(36)}`, qrId: qr.id, campaignId: t.campaignId, touchpointId: t.id, timestamp: iso(at), sessionId,
          ipHash: crypto.createHash('sha1').update(sessionId).digest('hex').slice(0, 16), deviceClass: device,
          os: device === 'desktop' ? 'Windows' : rand() < 0.55 ? 'iOS' : 'Android', language: rand() < 0.9 ? 'es' : 'en', isUnique, outcome: 'ok', isDemo: true,
        });
        qr.scansCount += 1;
        bump(branchId, t.campaignId, t.id, iso(at), 'scans');
        ev(sessionId, 'scan', at, t.campaignId, t.id);
        if (!isUnique) continue;
        bump(branchId, t.campaignId, t.id, iso(at), 'uniqueScans');
        const qf = t.quality;
        let tt = at + 4000;
        if (t.type === 'table_tent') {
          ev(sessionId, 'menu_view', (tt += 3000), t.campaignId, t.id);
        } else {
          if (rand() > 0.9) continue;
          ev(sessionId, 'landing_view', (tt += 2000), t.campaignId, t.id);
          bump(branchId, t.campaignId, t.id, iso(tt), 'landingViews');
          if (rand() > Math.min(0.95, 0.55 * Math.sqrt(qf))) continue;
          ev(sessionId, 'engaged', (tt += 15000), t.campaignId, t.id);
          bump(branchId, t.campaignId, t.id, iso(tt), 'engaged');
        }
        // Lead + claim
        let claimed = false;
        let customer: (Customer & { _w: number }) | null = null;
        if (rand() < 0.42 * Math.min(1.4, qf)) {
          customer = rand() < 0.6 ? pickCustomer() : null;
          const leadId = `lead_${leads.length.toString(36)}`;
          const contact = customer?.emailNormalized || `lead${leads.length}@example.com`;
          const snapshot = { first: { campaignId: t.campaignId, touchpointId: t.id, qrId: qr.id, at: iso(at) }, last: { campaignId: t.campaignId, touchpointId: t.id, qrId: qr.id, at: iso(at) }, model: 'last_touch', windowDays: 7, matchedBy: 'cookie', touchAgeHours: 0 };
          leads.push({
            id: leadId, campaignId: t.campaignId, qrId: qr.id, name: customer?.name, emailNormalized: contact, language: 'es',
            consent: { marketing: rand() < 0.55, privacyVersion: 'v1.0', timestamp: iso(tt), ipHash: 'demo' }, attribution: snapshot as any,
            status: 'coupon_issued', createdAt: iso((tt += 30000)), isDemo: true,
          } as any);
          ev(sessionId, 'lead_captured', tt, t.campaignId, t.id);
          bump(branchId, t.campaignId, t.id, iso(tt), 'leads');
          if (coupon) {
            claims.push({ id: `cl_${claims.length.toString(36)}`, couponId: coupon.id, walletId: `w_${sessionId}`, sessionId, leadId, emailNormalized: contact, attribution: snapshot as any, status: 'claimed', claimedAt: iso(tt), expiresAt: coupon.validTo, isDemo: true } as any);
            ev(sessionId, 'coupon_claimed', (tt += 5000), t.campaignId, t.id);
            bump(branchId, t.campaignId, t.id, iso(tt), 'claims');
            claimed = true;
          }
        }
        const pCart = Math.min(0.85, 0.33 * qf * (claimed ? 1.5 : 1));
        if (rand() > pCart) continue;
        ev(sessionId, 'add_to_cart', (tt += 60000 + rand() * 300000), t.campaignId, t.id);
        bump(branchId, t.campaignId, t.id, iso(tt), 'addToCart');
        if (rand() > 0.72) continue;
        ev(sessionId, 'checkout_started', (tt += 60000), t.campaignId, t.id);
        bump(branchId, t.campaignId, t.id, iso(tt), 'checkoutStarted');
        if (rand() > 0.8) continue;
        // Most convert within the hour; some come back days later (cookie / coupon attribution).
        const later = rand() < 0.2 ? Math.floor(rand() * 4 * dayMs) : 0;
        const orderAt = Math.min(tt + 120000 + later, now.getTime() - 600000);
        const touch = { campaignId: t.campaignId, touchpointId: t.id, qrId: qr.id, at: iso(at), couponId: claimed ? coupon?.id : undefined };
        const o = makeOrder(orderAt, {
          coupon: claimed ? coupon : undefined,
          customer: customer ?? (rand() < 0.5 ? pickCustomer() : null),
          familyBias: t.campaignId === 'camp_carta',
          attribution: { first: touch, last: touch, model: 'last_touch', windowDays: 7, matchedBy: claimed ? 'coupon' : 'cookie', touchAgeHours: Math.round((orderAt - at) / 360000) / 10 },
        });
        o.branchId = branchId;
        if (o.status === 'cancelled') o.status = 'completed';
        o.paymentStatus = 'paid';
        orders.push(o);
        ev(sessionId, 'order_completed', orderAt, t.campaignId, t.id, { orderId: o.id, valueMinor: o.totalMinor });
        bump(branchId, t.campaignId, t.id, o.createdAt, 'orders');
        bump(branchId, t.campaignId, t.id, o.createdAt, 'revenueMinor', o.totalMinor);
        bump(branchId, t.campaignId, t.id, o.createdAt, 'discountCostMinor', o.discountMinor);
        if (claimed && coupon && o.discountMinor > 0) {
          const cl = claims[claims.length - 1];
          cl.status = 'redeemed';
          coupon.redeemedCount += 1;
          redemptions.push({ id: `rd_${redemptions.length.toString(36)}`, couponId: coupon.id, claimId: cl.id, orderId: o.id, channel: 'online', discountMinor: o.discountMinor, redeemedAt: o.createdAt } as any);
        }
      }
    }
    distByTp[t.id] = Math.min(t.units, Math.round(qr.scansCount / (0.2 + t.quality * 0.1)));
  }

  // In-person walk-in redemptions (reception) — part of attributed revenue.
  for (let i = 0; i < 25; i++) {
    const t = pick(tpSpecs.filter((x) => couponByCamp[x.campaignId]));
    const coupon = couponByCamp[t.campaignId];
    const camp = campById[t.campaignId];
    const at = Math.max(new Date(camp.startDate).getTime(), now.getTime() - Math.floor(rand() * days * dayMs));
    if (at > Math.min(new Date(camp.endDate).getTime(), now.getTime())) continue;
    const bill = 45000 + Math.round(rand() * 110000 / 100) * 100;
    const freeItem = coupon.freeItemId ? menu.find((x) => x.id === coupon.freeItemId) : undefined;
    const disc = coupon.type === 'percent' ? Math.round((bill * coupon.value) / 10000) : freeItem?.price || 6400;
    const touch = { campaignId: t.campaignId, touchpointId: t.id, qrId: qrByTp[t.id].id, at: iso(at), couponId: coupon.id };
    const o: Order = {
      ...makeOrder(at, { customer: null, attribution: { first: touch, last: touch, model: 'last_touch', windowDays: 7, matchedBy: 'coupon', touchAgeHours: 1 } }),
      source: 'in_person', type: 'dine_in', tableSource: 'manual', status: 'completed', paymentStatus: 'paid', paymentMethod: 'pay_at_venue',
      items: [{ menuItemId: 'walkin', name: 'Consumo en salón', priceMinor: bill, qty: 1, discountMinor: disc, station: 'expo' }],
      subtotalMinor: bill, discountMinor: disc, totalMinor: bill - disc, tipMinor: 0, deliveryFeeMinor: 0, appliedCouponCode: coupon.code,
    };
    orders.push(o);
    coupon.redeemedCount += 1;
    redemptions.push({ id: `rd_${redemptions.length.toString(36)}`, couponId: coupon.id, claimId: '', orderId: o.id, channel: 'in_person', discountMinor: disc, billAmountMinor: bill, staffId: 'user_reception', redeemedAt: o.createdAt } as any);
    bump(o.branchId, t.campaignId, t.id, o.createdAt, 'orders');
    bump(o.branchId, t.campaignId, t.id, o.createdAt, 'revenueMinor', o.totalMinor);
    bump(o.branchId, t.campaignId, t.id, o.createdAt, 'discountCostMinor', disc);
  }

  // Today's open orders for the KDS, spread across SLA colors.
  const kdsAges = [3, 8, 12, 19, 24, 6];
  kdsAges.forEach((age, i) => {
    const at = now.getTime() - age * 60000;
    const status = i % 3 === 0 ? 'received' : i % 3 === 1 ? 'preparing' : 'quality_check';
    const o = makeOrder(at, { status });
    o.paymentStatus = o.paymentMethod === 'stripe' ? 'paid' : 'unpaid';
    o.statusHistory = [{ status: 'received', timestamp: o.createdAt }];
    o.stationTickets = [...new Set(o.items.map((it) => it.station))].map((st) => ({
      id: `tkt_${o.id}_${st}`, orderId: o.id, station: st, status: status === 'received' ? 'pending' : status === 'preparing' ? 'started' : 'ready',
    }));
    orders.push(o);
  });
  const pending = makeOrder(now.getTime() - 3 * 60000, { status: 'pending_confirmation' });
  pending.type = 'dine_in';
  pending.tableSource = 'manual';
  pending.tableNumber = '12';
  pending.paymentStatus = 'unpaid';
  pending.paymentMethod = 'pay_at_venue';
  pending.statusHistory = [{ status: 'pending_confirmation', timestamp: pending.createdAt }];
  orders.push(pending);

  // ---------------- Customers' dates, loyalty ----------------
  const spend: Record<string, number> = {};
  for (const o of orders) if (o.customerId && o.status !== 'cancelled') spend[o.customerId] = (spend[o.customerId] || 0) + o.pointsEarned;
  const activeCustomers = customers.filter((c) => firstOrderAt[c.id] || c.id === 'cust_mia');
  const loyalty: LoyaltyAccount[] = [];
  for (const c of activeCustomers) {
    const created = firstOrderAt[c.id] ? iso(new Date(firstOrderAt[c.id]).getTime() - 3600000) : c.createdAt || iso(now);
    (c as any).createdAt = created;
    (c as any).updatedAt = created;
    delete (c as any)._w;
    const pts = (spend[c.id] || 0) + 100;
    loyalty.push({
      id: `loy_${c.id}`, customerId: c.id, pointsBalance: pts, rolling12mPoints: pts,
      tier: pts >= 6000 ? 'totoro' : pts >= 2000 ? 'susuwatari' : 'kodama',
      referralCode: `KNS-${c.id.slice(5).toUpperCase()}`, joinedAt: created, updatedAt: iso(now),
    });
  }

  // ---------------- Costs & distribution ----------------
  const costs: CostEntry[] = [];
  const dist: DistributionLog[] = [];
  for (const t of tpSpecs) {
    const camp = campById[t.campaignId];
    costs.push({ id: `cost_print_${t.id}`, campaignId: t.campaignId, touchpointId: t.id, kind: 'print', amountMinor: t.units * t.unitCost, date: camp.startDate.slice(0, 10), note: `Impresión ${t.units} uds`, createdAt: camp.startDate } as any);
    // Distribution logged weekly across the whole active window (so any date range has its share).
    const total = t.impressions ? 0 : distByTp[t.id];
    const startMs = new Date(camp.startDate).getTime();
    const endMs = Math.min(new Date(camp.endDate).getTime(), now.getTime());
    const weeks = Math.max(1, Math.ceil((endMs - startMs) / (7 * dayMs)));
    let left = total;
    for (let k = 0; k < weeks && left > 0; k++) {
      const qty = k === weeks - 1 ? left : Math.round(total / weeks);
      const d = startMs + k * 7 * dayMs;
      dist.push({ id: `dist_${t.id}_${k}`, touchpointId: t.id, date: iso(d).slice(0, 10), quantity: qty, enteredBy: 'Comunicación', createdAt: iso(d) } as any);
      left -= qty;
    }
    const tp = touchpoints.find((x) => x.id === t.id)!;
    tp.unitsDistributed = dist.filter((x) => x.touchpointId === t.id).reduce((a, x) => a + x.quantity, 0);
  }

  // ---------------- Inventory with lots ----------------
  const inv: InventoryItem[] = (base.inventoryItems as InventoryItem[]).map((x) => ({ ...x, lots: [] }));
  // Stock levels derived from the simulated consumption of the last 28 days, so cover/forecast are realistic.
  const coverDays: Record<string, number> = { 'SKU-BROTH-TONKOTSU': 1.2, 'SKU-SHRIMP': 2.1, 'SKU-SALMON': 2.6, 'SKU-SQUID': 3.2, 'SKU-NOODLES': 3.5, 'SKU-PORK-BELLY': 4, 'SKU-TUNA': 4.5, 'SKU-LEMON': 6, 'SKU-RICE-SUSHI': 20, 'SKU-RICE-MOCHI': 14 };
  const recipeBySku: Record<string, Record<string, number>> = {};
  const recipesPre = buildRecipes(menu);
  for (const r of recipesPre) (recipeBySku[r.sku] ||= {})[r.menuItemId] = r.qty;
  const since28 = now.getTime() - 28 * dayMs;
  const sold: Record<string, number> = {};
  for (const o of orders) if (new Date(o.createdAt).getTime() >= since28 && o.status !== 'cancelled') for (const it of o.items) sold[it.menuItemId] = (sold[it.menuItemId] || 0) + it.qty;
  for (const it of inv) {
    const perDay = Object.entries(recipeBySku[it.sku] || {}).reduce((a, [mid, qty]) => a + (sold[mid] || 0) * qty, 0) / 28;
    if (perDay > 0) {
      it.onHand = Math.round(perDay * (coverDays[it.sku] ?? 5) * 10) / 10;
      it.parLevel = Math.round(perDay * 3 * 10) / 10;
    }
  }
  inv.forEach((it) => {
    const nLots = it.perishable ? 2 : 1;
    it.lots = Array.from({ length: nLots }, (_, k) => {
      const received = now.getTime() - (k + 1) * Math.max(1, Math.round(it.shelfLifeDays / 3)) * dayMs;
      return { lotId: `${it.sku}-L${k + 1}`, receivedAt: iso(received), qty: Math.round((it.onHand / nLots) * 10) / 10, expiry: iso(received + it.shelfLifeDays * dayMs) };
    });
    (it as any).branchId = 'branch_central';
    it.countedAt = iso(now.getTime() - dayMs); // the demo stock counts as counted yesterday
    it.active = true;
  });
  const recipes = recipesPre;

  // ---------------- Write ----------------
  const tag = <T,>(arr: T[]) => arr.map((x: any) => ({ ...x, isDemo: true }));
  await store.campaigns.insertMany(tag(campaigns), q);
  await store.touchpoints.insertMany(tag(touchpoints), q);
  await store.qrCodes.insertMany(tag(qrCodes), q);
  await store.coupons.insertMany(tag(coupons), q);
  await store.customers.insertMany(activeCustomers as any, q);
  await store.loyaltyAccounts.insertMany(tag(loyalty), q);
  await store.inventoryItems.insertMany(tag(inv), q);
  await q(
    `INSERT INTO docs (collection, id, data) SELECT 'recipeLines', x->>'id', x FROM jsonb_array_elements($1::jsonb) x ON CONFLICT DO NOTHING`,
    [JSON.stringify(recipes)]
  );
  await store.costEntries.insertMany(tag(costs), q);
  await store.distributionLogs.insertMany(tag(dist), q);
  await store.reservations.insertMany(tag(base.reservations as any[]), q);
  await store.orders.insertMany(orders, q);
  await store.scanEvents.insertMany(scans, q, 1000);
  await store.funnelEvents.insertMany(funnel, q, 1000);
  await store.leads.insertMany(leads, q);
  await store.couponClaims.insertMany(claims, q);
  await store.couponRedemptions.insertMany(redemptions, q);
  await store.statsDaily.insertMany([...stats.values()].map((s) => ({ ...s, isDemo: true })), q);

  console.log(`[seed] orders=${orders.length} scans=${scans.length} funnel=${funnel.length} customers=${activeCustomers.length} leads=${leads.length} claims=${claims.length}`);
  void env;
}


function buildRecipes(menu: MenuItem[]) {
  const recipes: { id: string; menuItemId: string; sku: string; qty: number }[] = [];
  const addR = (menuItemId: string, sku: string, qty: number) => recipes.push({ id: `rcp_${menuItemId}_${sku}`, menuItemId, sku, qty });
  const ramenBowl = (id: string, bowls = 1) => {
    addR(id, 'SKU-BROTH-TONKOTSU', 0.45 * bowls); addR(id, 'SKU-NOODLES', 0.14 * bowls); addR(id, 'SKU-NITAMAGO', 1 * bowls);
  };
  for (const r of ['ramen_kodama', 'ramen_mononoke', 'ramen_chihiro', 'ramen_kaonashi', 'ramen_porco_pagot']) ramenBowl(r);
  ramenBowl('combo_mononoke_rabas'); ramenBowl('combo_sushi_kodama', 2); ramenBowl('combo_ritual_kodama', 4);
  addR('ramen_kodama', 'SKU-PORK', 0.06); addR('ramen_kodama', 'SKU-CHICKEN', 0.06);
  addR('ramen_mononoke', 'SKU-BEEF', 0.05); addR('ramen_mononoke', 'SKU-PORK', 0.05); addR('ramen_mononoke', 'SKU-CHICKEN', 0.05);
  addR('ramen_chihiro', 'SKU-SHRIMP', 0.07); addR('ramen_chihiro', 'SKU-SQUID', 0.05);
  addR('ramen_kaonashi', 'SKU-PORK', 0.04); addR('ramen_kaonashi', 'SKU-CHICKEN', 0.04); addR('ramen_kaonashi', 'SKU-SHRIMP', 0.05); addR('ramen_kaonashi', 'SKU-SQUID', 0.04);
  addR('ramen_porco_pagot', 'SKU-PORK-BELLY', 0.14);
  addR('dish_gyozas_nausicaa', 'SKU-PORK', 0.06); addR('dish_gyozas_nausicaa', 'SKU-SHRIMP', 0.03);
  addR('dish_rabas_fujimoto', 'SKU-SQUID', 0.1); addR('dish_rabas_fujimoto', 'SKU-SHRIMP', 0.08);
  addR('dish_alitas_howl', 'SKU-WINGS', 0.5);
  addR('dish_arroz_porco_rosso', 'SKU-SHRIMP', 0.06); addR('dish_arroz_porco_rosso', 'SKU-SQUID', 0.05); addR('dish_arroz_porco_rosso', 'SKU-CHICKEN', 0.05); addR('dish_arroz_porco_rosso', 'SKU-PORK', 0.05);
  addR('dish_totoro_bao', 'SKU-PORK', 0.06); addR('dish_totoro_bao', 'SKU-CHICKEN', 0.06);
  addR('dish_calcifer_maki', 'SKU-SHRIMP', 0.06); addR('dish_boh_maki', 'SKU-SHRIMP', 0.06);
  addR('dish_nabo_maki', 'SKU-SALMON', 0.09); addR('dish_haku_maki', 'SKU-TUNA', 0.09);
  addR('dish_mochis', 'SKU-RICE-MOCHI', 0.12);
  for (const m of menu) {
    if (m.category === 'sushi') addR(m.id, 'SKU-RICE-SUSHI', 0.2);
    if (m.id.startsWith('drink_limonada')) addR(m.id, 'SKU-LEMON', 0.08);
  }
  addR('combo_sushi_gyozas', 'SKU-RICE-SUSHI', 0.2); addR('combo_sushi_kodama', 'SKU-RICE-SUSHI', 0.2);
  addR('combo_porco_alitas', 'SKU-WINGS', 0.5); addR('combo_totoro_alitas', 'SKU-WINGS', 0.5); addR('combo_banquete_porco', 'SKU-WINGS', 1);
  addR('combo_mononoke_rabas', 'SKU-SQUID', 0.1); addR('combo_banquete_porco', 'SKU-SQUID', 0.1); addR('combo_ritual_kodama', 'SKU-SQUID', 0.1);
  return recipes;
}
