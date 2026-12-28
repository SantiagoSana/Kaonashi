import test from 'node:test';
import assert from 'node:assert/strict';
import { getMenuItems } from '../src/lib/data/seed-data';
import { BEBIDAS_CALIENTES, KANJI_PERSONAS, KANJI_PLATO, conOpciones, variantes } from '../src/lib/cartaImpresa';

const menu = getMenuItems();
const plato = (id: string) => menu.find((d) => d.id === id)!;

test('printed Japanese: every entry belongs to a dish on the menu', () => {
  for (const id of [...Object.keys(KANJI_PLATO), ...BEBIDAS_CALIENTES]) assert.ok(plato(id), `unknown dish ${id}`);
});

test('printed Japanese: dishes whose print is wrong or missing show none', () => {
  for (const id of ['dish_haku_maki', 'ramen_porco_pagot', 'retail_cafe_kaonashi']) assert.equal(KANJI_PLATO[id], undefined, id);
});

test('every shared ritual falls in a printed group (1, 2 or 4 people)', () => {
  for (const d of menu.filter((x) => x.category === 'sharing')) assert.ok(KANJI_PERSONAS[d.serves!], d.id);
});

test('variants show the final price, grouped', () => {
  assert.deepEqual(variantes(plato('ramen_kodama'), 'es'), [
    { nombre: 'cerdo o pollo', precio: 30900 },
    { nombre: 'res', precio: 32900 },
  ]);
  assert.deepEqual(variantes(plato('dish_calcifer_maki'), 'es').map((v) => v.precio), [30900, 35900]);
  // A free choice (broth heat) is an option, not a price variant.
  assert.ok(conOpciones(plato('ramen_mononoke')));
  assert.deepEqual(variantes(plato('ramen_mononoke'), 'es'), []);
});
