import React, { createContext, useContext } from 'react';
import { RestaurantStatus, useRestaurantStatus } from '../lib/useRestaurantStatus';

/**
 * Root of the customer site (Linterna design, docs/DISENO.md).
 * Reads the live kitchen status once and sets data-cocina on the root, so the
 * tokens in styles/linterna.css dim the lantern when the kitchen is closed.
 */
const CocinaContext = createContext<RestaurantStatus | null>(null);

/** Live kitchen status for customer screens (null while loading). */
export const useCocina = () => useContext(CocinaContext);

export const SitioCliente: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useRestaurantStatus();
  // Until the status arrives the lantern stays lit: the server still rejects orders when closed.
  const cerrada = status?.kitchenOpen === false;
  return (
    <CocinaContext.Provider value={status}>
      <div
        data-cocina={cerrada ? 'cerrada' : 'abierta'}
        className="sitio-cliente min-h-screen flex flex-col bg-fondo text-texto font-texto font-medium text-cuerpo antialiased touch-manipulation"
      >
        {children}
      </div>
    </CocinaContext.Provider>
  );
};
