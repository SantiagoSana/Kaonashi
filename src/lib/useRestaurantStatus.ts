import { useEffect, useState } from 'react';

export interface RestaurantStatus {
  kitchenOpen: boolean;
  kitchenNote: string | null;
  policyVersion: string;
  nearRadiusM: number;
  nearFeeMinor: number;
  waitMinutes: number;
  /** A payment gateway (Wompi) is configured. */
  onlinePayments?: boolean;
}

/** Live operating status (kitchen open, delivery terms). The server enforces the same values on every order. */
export function useRestaurantStatus(): RestaurantStatus | null {
  const [status, setStatus] = useState<RestaurantStatus | null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/restaurant/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && d && setStatus(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

export const formatCop = (minor: number) => `${minor < 0 ? '-' : ''}$${Math.abs(Math.round(minor)).toLocaleString('es-CO')}`;
