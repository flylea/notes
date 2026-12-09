import { Home, Package } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { APP_NAME } from '@/lib/app';
import { cn } from '@/lib/utils';

// 导航配置抽成数组，新增页面只加一项，不用改 JSX 结构
const navItems = [{ to: '/', label: 'Home', icon: Home, end: true }];

// 侧边栏只负责导航展示，当前路由高亮交给 NavLink 的 isActive 详见：https://reactrouter.com/api/components/NavLink
const Sidebar = () => {
  return (
    <aside className="hidden w-60 shrink-0 border-r bg-muted/30 p-4 md:block">
      <div className="mb-6 flex items-center gap-2 px-2" >
        <Package className="size-5" />
        <span className="font-semibold">{APP_NAME}</span>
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
};

export default Sidebar;
