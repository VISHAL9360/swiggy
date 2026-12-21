import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { QuickPickItem } from '../types';

export interface DraftCartEntry {
  item: QuickPickItem;
  qty: number;
}

interface DraftCartState {
  slotId: string | null;
  restaurantId: string | null;
  restaurantName: string;
  entries: Record<string, DraftCartEntry>;
}

interface CartContextValue {
  slotId: string | null;
  restaurantId: string | null;
  restaurantName: string;
  entries: Record<string, DraftCartEntry>;
  itemsList: DraftCartEntry[];
  totalQty: number;
  subtotal: number;
  estimatedPayable: number;
  setQty: (slotId: string, restaurantId: string, restaurantName: string, item: QuickPickItem, delta: number) => void;
  getQty: (slotId: string, itemId: string) => number;
  clearCart: () => void;
}

const STORAGE_KEY = 'breakbite_draft_cart_v2';
const EMPTY_CART: DraftCartState = { slotId: null, restaurantId: null, restaurantName: '', entries: {} };

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<DraftCartState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw) as DraftCartState;
    } catch {
      // ignore corrupted draft cart
    }
    return EMPTY_CART;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const setQty = (
    slotId: string,
    restaurantId: string,
    restaurantName: string,
    item: QuickPickItem,
    delta: number,
  ) => {
    setState((prev) => {
      if (prev.slotId && prev.slotId !== slotId && delta > 0) {
        return {
          slotId,
          restaurantId,
          restaurantName,
          entries: { [item.id]: { item, qty: 1 } },
        };
      }
      const current = prev.entries[item.id]?.qty || 0;
      const next = Math.min(5, Math.max(0, current + delta));
      const updated = { ...prev.entries };
      if (next === 0) {
        delete updated[item.id];
      } else {
        updated[item.id] = { item, qty: next };
      }
      if (Object.keys(updated).length === 0) return EMPTY_CART;
      return { slotId, restaurantId, restaurantName, entries: updated };
    });
  };

  const getQty = (slotId: string, itemId: string) =>
    state.slotId === slotId ? state.entries[itemId]?.qty || 0 : 0;

  const clearCart = () => setState(EMPTY_CART);

  const itemsList = useMemo(() => Object.values(state.entries), [state.entries]);
  const totalQty = useMemo(() => itemsList.reduce((sum, e) => sum + e.qty, 0), [itemsList]);
  const subtotal = useMemo(() => itemsList.reduce((sum, e) => sum + e.item.price * e.qty, 0), [itemsList]);
  const estimatedPayable = useMemo(() => {
    if (subtotal === 0) return 0;
    const discount = subtotal >= 40 ? 4 : 2;
    return Math.max(0, subtotal + 6 + 2 - discount);
  }, [subtotal]);

  return (
    <CartContext.Provider
      value={{
        slotId: state.slotId,
        restaurantId: state.restaurantId,
        restaurantName: state.restaurantName,
        entries: state.entries,
        itemsList,
        totalQty,
        subtotal,
        estimatedPayable,
        setQty,
        getQty,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
