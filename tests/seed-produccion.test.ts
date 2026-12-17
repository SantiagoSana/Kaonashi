// Production must never wipe or reseed its database on its own, whatever SEED_VERSION or SEED_PROFILE say.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.PGLITE_DIR = 'memory';
process.env.SEED_PROFILE = 'demo-academico';
process.env.SEED_DAYS = '7';
delete process.env.DATABASE_URL;

test('decidirSemilla: production only seeds an empty database', async () => {
  const { decidirSemilla, SEED_VERSION } = await import('../src/server/seed');
  assert.equal(decidirSemilla('production', 'kaonashi', null), 'sembrar');
  assert.equal(decidirSemilla('production', 'kaonashi', { profile: 'kaonashi', version: 'v0' }), 'conservar');
  assert.equal(decidirSemilla('production', 'kaonashi', { profile: 'demo-academico', version: SEED_VERSION }), 'conservar-produccion');
  assert.equal(decidirSemilla('production', 'demo-academico', { profile: 'demo-academico', version: 'v0' }), 'conservar-produccion');
  // Outside production the old behaviour stays: an outdated demo is replaced.
  assert.equal(decidirSemilla('staging', 'demo-academico', { profile: 'demo-academico', version: 'v0' }), 'reemplazar');
  assert.equal(decidirSemilla('development', 'kaonashi', { profile: 'demo-academico', version: SEED_VERSION }), 'reemplazar');
});

test('production keeps every document when SEED_VERSION and SEED_PROFILE change', { timeout: 120000 }, async () => {
  const { getStore } = await import('../src/server/store');
  const { ensureSeeded } = await import('../src/server/seed');
  const { resetEnvCache } = await import('../src/lib/env');
  const store = await getStore();

  // A "real" order placed after the demo was generated.
  await store.sql(`INSERT INTO docs (collection, id, data) VALUES ('orders', 'ord_real_1', $1::jsonb)`, [
    JSON.stringify({ id: 'ord_real_1', createdAt: new Date(Date.now() + 60_000).toISOString(), isDemo: false, totalMinor: 40900 }),
  ]);
  const contar = async () => (await store.sql<{ n: number }>(`SELECT count(*)::int AS n FROM docs`))[0].n;
  const version = async () => (await store.sql<{ v: any }>(`SELECT value AS v FROM system_meta WHERE key = 'seed_version'`))[0].v;
  const antes = await contar();

  // A deploy brings a new SEED_VERSION and switches the profile.
  await store.sql(`UPDATE system_meta SET value = jsonb_set(value, '{version}', '"v0-antigua"') WHERE key = 'seed_version'`);
  process.env.SEED_PROFILE = 'kaonashi';
  resetEnvCache();

  await ensureSeeded(store, { appEnv: 'production' });
  assert.equal(await contar(), antes, 'production deleted documents');
  assert.equal((typeof (await version()) === 'string' ? JSON.parse(await version()) : await version()).version, 'v0-antigua', 'production rewrote the seed version');

  // Control: outside production the same situation replaces the demo and keeps only real input.
  await ensureSeeded(store, { appEnv: 'development' });
  const despues = await contar();
  assert.ok(despues < antes, 'outside production the outdated demo is replaced');
  assert.ok((await store.sql(`SELECT 1 FROM docs WHERE id = 'ord_real_1'`)).length === 1, 'the real order survives the replacement');

  process.env.SEED_PROFILE = 'demo-academico';
  resetEnvCache();
});

test('APP_ENV=production refuses the demo profile', async () => {
  const { getEnv, resetEnvCache } = await import('../src/lib/env');
  const guardado = { ...process.env };
  try {
    Object.assign(process.env, {
      APP_ENV: 'production',
      SEED_PROFILE: 'demo-academico',
      DATABASE_URL: 'postgres://usuario:clave@localhost/kaonashi',
      SESSION_SECRET: 'x'.repeat(40),
      QR_HMAC_SECRET: 'y'.repeat(40),
      OTP_PEPPER: 'z'.repeat(40),
    });
    resetEnvCache();
    assert.throws(() => getEnv(), /cannot use SEED_PROFILE=demo-academico/);
    process.env.SEED_PROFILE = 'kaonashi';
    resetEnvCache();
    assert.equal(getEnv().SEED_PROFILE, 'kaonashi');
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in guardado)) delete process.env[k];
    Object.assign(process.env, guardado);
    resetEnvCache();
  }
});
