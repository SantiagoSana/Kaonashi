import type { Order, OrderStatus } from './types';

/** Stages of an order as the customer follows them. `texto` is a key of `order` in messages/. */
export interface Etapa {
  clave: string;
  texto: string;
  estado: 'hecha' | 'actual' | 'pendiente';
}

const FIN: OrderStatus[] = ['served', 'delivered', 'completed'];

function pasosDe(tipo: Order['type']): { clave: string; texto: string; estados: OrderStatus[] }[] {
  return [
    { clave: 'recibido', texto: 'stageReceived', estados: ['pending_confirmation', 'received'] },
    { clave: 'cocina', texto: 'stagePrep', estados: ['preparing'] },
    { clave: 'cuidado', texto: 'stageBar', estados: ['quality_check'] },
    // At the table there is nothing to pick up nor to send.
    ...(tipo === 'dine_in' ? [] : [{ clave: 'salida', texto: tipo === 'delivery' ? 'stageTransit' : 'stageReady', estados: ['out_for_delivery', 'ready_for_pickup'] as OrderStatus[] }]),
    { clave: 'fin', texto: tipo === 'dine_in' ? 'st_served' : 'stageDelivered', estados: FIN },
  ];
}

const indiceDe = (o: Pick<Order, 'type' | 'status'>) => {
  const pasos = pasosDe(o.type);
  const i = pasos.findIndex((p) => p.estados.includes(o.status));
  // A table order marked ready for pickup by mistake waits at the last touch, it does not go blank.
  return i < 0 && (o.status === 'ready_for_pickup' || o.status === 'out_for_delivery') ? pasos.length - 2 : i;
};

/** Empty while there is nothing to follow: waiting for the payment, cancelled or refunded. */
export function etapasDe(o: Pick<Order, 'type' | 'status'>): Etapa[] {
  const actual = indiceDe(o);
  if (actual < 0) return [];
  const pasos = pasosDe(o.type);
  const terminado = actual === pasos.length - 1;
  return pasos.map((p, i) => ({ clave: p.clave, texto: p.texto, estado: i < actual || terminado ? 'hecha' : i === actual ? 'actual' : 'pendiente' }));
}

/** How much of the ensō is painted, from 0 to 1. */
export function avanceDe(o: Pick<Order, 'type' | 'status'>): number {
  const actual = indiceDe(o);
  return actual < 0 ? 0 : (actual + 1) / pasosDe(o.type).length;
}
