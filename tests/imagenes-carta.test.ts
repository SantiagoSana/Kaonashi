import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getMenuItems } from '../src/lib/data/seed-data';
import { FOTOS, RECORTES, recorteDe } from '../src/lib/imagenesCarta';

const publico = (src: string) => path.join(process.cwd(), 'public', src);

test('carta viva images: every file exists, in both widths', () => {
  for (const [nombre, i] of Object.entries({ ...RECORTES, ...FOTOS })) {
    assert.ok(fs.existsSync(publico(i.src)), `${nombre}: missing ${i.src}`);
    assert.ok(fs.existsSync(publico(i.srcPeq)), `${nombre}: missing ${i.srcPeq}`);
    assert.ok(i.w > 0 && i.h > 0 && i.wPeq <= i.w, `${nombre}: bad size`);
    assert.match(i.src, /\.webp$/, `${nombre}: not WebP`);
  }
});

test('carta viva images: every cut-out belongs to a dish on the menu', () => {
  const menu = getMenuItems();
  const conRecorte = menu.filter((d) => recorteDe(d.id));
  assert.ok(conRecorte.length >= 10, `only ${conRecorte.length} dishes have a cut-out`);
  // Every cut-out file is used by at least one dish.
  const usados = new Set(conRecorte.map((d) => recorteDe(d.id)!.src));
  for (const [nombre, i] of Object.entries(RECORTES)) assert.ok(usados.has(i.src), `${nombre} is not used by any dish`);
});
