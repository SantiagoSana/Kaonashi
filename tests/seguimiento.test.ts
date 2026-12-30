// What the customer sees while following an order: the stages of each kind of order and how far the ensō is painted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { avanceDe, etapasDe } from '../src/lib/seguimiento';
import es from '../messages/es.json';
import type { OrderStatus } from '../src/lib/types';

const claves = (type: any, status: OrderStatus) => etapasDe({ type, status }).map((e) => `${e.clave}:${e.estado}`);

test('each kind of order has its own stages, and they exist in the messages', () => {
  assert.deepEqual(claves('takeaway', 'preparing'), ['recibido:hecha', 'cocina:actual', 'cuidado:pendiente', 'salida:pendiente', 'fin:pendiente']);
  assert.deepEqual(claves('dine_in', 'preparing'), ['recibido:hecha', 'cocina:actual', 'cuidado:pendiente', 'fin:pendiente']);
  for (const type of ['dine_in', 'takeaway', 'delivery'] as const)
    for (const e of etapasDe({ type, status: 'received' })) assert.ok((es as any).order[e.texto], e.texto);
  assert.equal(etapasDe({ type: 'delivery', status: 'received' })[3].texto, 'stageTransit');
  assert.equal(etapasDe({ type: 'takeaway', status: 'received' })[3].texto, 'stageReady');
});

test('the ensō only grows and closes at the end', () => {
  const caminos: Record<string, OrderStatus[]> = {
    dine_in: ['pending_confirmation', 'received', 'preparing', 'quality_check', 'served', 'completed'],
    takeaway: ['received', 'preparing', 'quality_check', 'ready_for_pickup', 'completed'],
    delivery: ['received', 'preparing', 'quality_check', 'out_for_delivery', 'delivered', 'completed'],
  };
  for (const [type, camino] of Object.entries(caminos)) {
    const v = camino.map((status) => avanceDe({ type: type as any, status }));
    assert.ok(v[0] > 0 && v.every((x, i) => !i || x >= v[i - 1]), `${type}: ${v}`);
    assert.equal(v.at(-1), 1);
    assert.ok(etapasDe({ type: type as any, status: camino.at(-1)! }).every((e) => e.estado === 'hecha'));
  }
});

test('nothing to follow: waiting for the payment, cancelled, refunded', () => {
  for (const status of ['awaiting_payment', 'cancelled', 'refunded'] as OrderStatus[]) {
    assert.deepEqual(etapasDe({ type: 'takeaway', status }), []);
    assert.equal(avanceDe({ type: 'takeaway', status }), 0);
  }
});
