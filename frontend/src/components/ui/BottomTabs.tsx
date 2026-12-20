import { NavLink } from 'react-router-dom';
import { NavItem } from './Navbar';

export function BottomTabs({ items }: { items: NavItem[] }) {
  return (
    <nav
      aria-label="Mobile Student Navigation"
      className="fixed bottom-0 inset-x-0 z-30 border-t border-swiggy-border bg-swiggy-white md:hidden"
    >
      <div className="grid grid-cols-5">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center py-2 text-[11px] font-bold ${
                isActive ? 'text-swiggy-orange' : 'text-swiggy-text-secondary'
              }`
            }
          >
            {item.icon}
            <span className="mt-1">{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
