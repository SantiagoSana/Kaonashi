import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { RestaurantStatus, useRestaurantStatus } from '../lib/useRestaurantStatus';
import { CartDrawer } from './CartDrawer';

/**
 * Root of the customer site (Linterna design, docs/DISENO.md).
 * - Reads the live kitchen status once and sets data-cocina on the root, so the tokens in
 *   styles/linterna.css dim the lantern when the kitchen is closed.
 * - Owns the order drawer, so any screen can open it ("Ver tu pedido").
 * - Knows whether a screen shows the bottom order bar, so floating buttons move above it.
 */
interface SitioUi {
  abrirPedido: () => void;
  barraPedido: boolean;
  setBarraPedido: (v: boolean) => void;
}

const CocinaContext = createContext<RestaurantStatus | null>(null);
const SitioUiContext = createContext<SitioUi>({ abrirPedido: () => {}, barraPedido: false, setBarraPedido: () => {} });

/** Live kitchen status for customer screens (null while loading). */
export const useCocina = () => useContext(CocinaContext);
/** Shared UI of the customer site: open the order drawer, bottom order bar. */
export const useSitio = () => useContext(SitioUiContext);

export const SitioCliente: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useRestaurantStatus();
  const [pedidoAbierto, setPedidoAbierto] = useState(false);
  const [barraPedido, setBarraPedido] = useState(false);
  const abrirPedido = useCallback(() => setPedidoAbierto(true), []);
  const ui = useMemo(() => ({ abrirPedido, barraPedido, setBarraPedido }), [abrirPedido, barraPedido]);
  // Until the status arrives the lantern stays lit: the server still rejects orders when closed.
  const cerrada = status?.kitchenOpen === false;

  return (
    <CocinaContext.Provider value={status}>
      <SitioUiContext.Provider value={ui}>
        <div
          data-cocina={cerrada ? 'cerrada' : 'abierta'}
          className="sitio-cliente min-h-screen flex flex-col bg-fondo text-texto font-texto font-medium text-cuerpo antialiased touch-manipulation"
        >
          {children}
          <CartDrawer isOpen={pedidoAbierto} onClose={() => setPedidoAbierto(false)} />
        </div>
      </SitioUiContext.Provider>
    </CocinaContext.Provider>
  );
};
