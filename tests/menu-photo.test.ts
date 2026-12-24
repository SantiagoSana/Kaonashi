import test from 'node:test';
import assert from 'node:assert/strict';
import { getMenuItems, DISH_PHOTOS } from '../src/lib/data/seed-data';
import { fondoFotoDe } from '../src/lib/types';

test('fondoFoto defaults to claro when a dish does not declare it', () => {
  assert.equal(fondoFotoDe({}), 'claro');
  assert.equal(fondoFotoDe({ fondoFoto: 'oscuro' }), 'oscuro');
});

test('every seeded dish photo is declared as shot on a light background', () => {
  const withPhoto = getMenuItems().filter((i) => i.imageUrl);
  assert.equal(withPhoto.length, Object.keys(DISH_PHOTOS).length);
  for (const item of withPhoto) assert.equal(item.fondoFoto, 'claro', item.id);
  for (const item of getMenuItems().filter((i) => !i.imageUrl)) assert.equal(item.fondoFoto, undefined, item.id);
});
