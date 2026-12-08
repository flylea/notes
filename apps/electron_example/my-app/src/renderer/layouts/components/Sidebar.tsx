import { Home, Package } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { cn } from '@/renderer/lib/utils';

const navItems = [{ to: '/', label: 'Home', icon: Home, end: true }];

export default function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 border-r bg-muted/30 p-4 md:block">
      <div className="mb-6 flex items-center gap-2 px-2">
        <Package className="size-5" />
        <span className="font-semibold">my-app</span>
      </div>

      <nav className="space-y-1">
        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            }
          >
            <Icon className="size-4" />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
