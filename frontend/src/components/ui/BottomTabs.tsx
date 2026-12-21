import React from 'react';
import { NavLink } from 'react-router-dom';
import { useCart } from '../../context/CartContext';

export interface BottomTabItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

export function BottomTabs({ items }: { items: BottomTabItem[] }) {
  const { totalQty } = useCart();

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t border-swiggy-border bg-swiggy-white/95 backdrop-blur-md shadow-[0_-4px_16px_rgba(40,44,63,0.08)]"
    >
      <div className="grid grid-cols-5 h-16">
        {items.slice(0, 5).map((item) => {
          const isCart = item.to === '/student/cart';
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
                  isActive ? 'text-swiggy-orange' : 'text-swiggy-text-secondary hover:text-swiggy-text-primary'
                }`
              }
            >
              <span className="relative">
                {item.icon}
                {isCart && totalQty > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-swiggy-orange px-1 text-[9px] font-extrabold text-swiggy-white">
                    {totalQty}
                  </span>
                )}
              </span>
              <span className="truncate max-w-[66px]">{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
