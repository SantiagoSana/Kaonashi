import test from 'node:test';
import assert from 'node:assert/strict';
import es from '../messages/es.json';
import en from '../messages/en.json';
import ja from '../messages/ja.json';
import { getMenuItems } from '../src/lib/data/seed-data';
import { PREGUNTAS, TODOS_LOS_RESULTADOS, resultadoDe, MOCHIS_ID, QUIZ_JA_REVISADO } from '../src/lib/quiz';

const menu = getMenuItems();
const porId = new Map(menu.map((d) => [d.id, d]));

test('quiz: every answer combination has a result (27)', () => {
  let n = 0;
  for (const a of PREGUNTAS[0].opciones)
    for (const b of PREGUNTAS[1].opciones)
      for (const c of PREGUNTAS[2].opciones) {
        assert.ok(resultadoDe(a, b, c), `${a}-${b}-${c}`);
        n++;
      }
  assert.equal(n, 27);
  assert.equal(new Set(TODOS_LOS_RESULTADOS.map((r) => r.id)).size, 27, 'each combination ends in its own result');
});

test('quiz: every dish and preset choice exists on the menu', () => {
  assert.ok(porId.get(MOCHIS_ID), 'mochis');
  for (const r of TODOS_LOS_RESULTADOS)
    for (const p of r.platos) {
      const d = porId.get(p.id);
      assert.ok(d, `${r.id}: ${p.id} is not on the menu`);
      for (const m of p.mods || []) assert.ok(d!.modifiers?.some((x) => x.id === m), `${r.id}: ${p.id} has no option ${m}`);
    }
});

test('quiz: "para morder" never ends in ramen, and the solo results are single dishes', () => {
  for (const c of PREGUNTAS[2].opciones) {
    for (const a of PREGUNTAS[0].opciones) {
      const r = resultadoDe(a, 'morder', c);
      for (const p of r.platos) assert.notEqual(porId.get(p.id)?.category, 'ramen', `${a}-morder-${c}`);
    }
    for (const b of PREGUNTAS[1].opciones) {
      const platos = resultadoDe('uno', b, c).platos;
      assert.equal(platos.reduce((n, p) => n + p.qty, 0), 1, `uno-${b}-${c}`);
    }
  }
});

test('quiz: rituals marked as bringing mochis really include them', () => {
  for (const r of TODOS_LOS_RESULTADOS.filter((x) => x.incluyeMochis)) {
    const d = porId.get(r.platos[0].id)!;
    assert.match(d.ingredients.join(' ') + d.descriptions.es, /mochi/i, r.id);
  }
});

test('quiz: every result has its phrase in the three languages; Japanese stays hidden until reviewed', () => {
  for (const r of TODOS_LOS_RESULTADOS)
    for (const [l, m] of [['es', es], ['en', en], ['ja', ja]] as const) assert.ok((m as any).quiz[r.id], `${l}: quiz.${r.id}`);
  assert.equal(QUIZ_JA_REVISADO, false);
});

test('quiz: the share image only uses Japanese printed on the menu', async () => {
  const { kanjiDeCategoria } = await import('../src/lib/quiz');
  const impresos = new Set(['前菜', '共の儀', '寿司', '拉麺', '特別', '飲み物', 'カオナシ']);
  for (const r of TODOS_LOS_RESULTADOS) assert.ok(impresos.has(kanjiDeCategoria(porId.get(r.platos[0].id)?.category)), r.id);
});
