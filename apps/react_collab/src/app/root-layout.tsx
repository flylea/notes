import { NavLink, Outlet, ScrollRestoration } from "react-router";
import { organization } from "../shared/data/demo";

const navClass = ({ isActive }: { isActive: boolean }) =>
  isActive
    ? "text-sm font-semibold text-accent"
    : "text-sm text-muted transition hover:text-ink";

export function RootLayout() {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-panel/90">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <NavLink to="/" className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-accent text-sm font-semibold text-white">
              R
            </span>
            <span>
              <span className="block font-display text-lg leading-5">
                React 协作台
              </span>
              <span className="block font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
                {organization.name}
              </span>
            </span>
          </NavLink>

          <nav className="flex items-center gap-5" aria-label="主导航">
            <NavLink to={`/orgs/${organization.slug}`} end className={navClass}>
              组织概览
            </NavLink>
            <NavLink to={`/orgs/${organization.slug}/projects`} className={navClass}>
              项目
            </NavLink>
            <NavLink
              to={`/orgs/${organization.slug}/settings/members`}
              className={navClass}
            >
              成员
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-12">
        <Outlet />
      </main>

      <ScrollRestoration />
    </div>
  );
}
