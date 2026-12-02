import { NavLink, Outlet, useParams } from "react-router";
import { organization } from "../../shared/data/demo";

const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive
    ? "border-b-2 border-accent pb-2 text-sm font-semibold text-ink"
    : "border-b-2 border-transparent pb-2 text-sm text-muted transition hover:text-ink";

export function OrganizationLayout() {
  const { orgSlug = "" } = useParams<{ orgSlug: string }>();

  if (orgSlug !== organization.slug) {
    return (
      <section className="rounded-xl border border-line bg-panel p-8">
        <p className="font-mono text-xs tracking-[0.18em] text-accent uppercase">
          Organization
        </p>
        <h1 className="mt-3 font-display text-3xl">找不到这个组织</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          当前演示数据只包含一个组织。换回可见的组织地址后，项目列表才会出现。
        </p>
      </section>
    );
  }

  return (
    <section>
      <header className="border-b border-line pb-4">
        <p className="font-mono text-[11px] tracking-[0.2em] text-accent uppercase">
          Organization / {organization.slug}
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-4xl">{organization.name}</h1>
            <p className="mt-2 text-sm text-muted">
              {organization.plan} 计划 · 多项目协作空间
            </p>
          </div>
          <span className="rounded-full border border-line bg-panel px-3 py-1 font-mono text-[11px] text-muted">
            tenant-scoped
          </span>
        </div>
        <nav className="mt-6 flex gap-5" aria-label="组织导航">
          <NavLink to={`/orgs/${organization.slug}`} end className={tabClass}>
            概览
          </NavLink>
          <NavLink to={`/orgs/${organization.slug}/projects`} className={tabClass}>
            项目
          </NavLink>
          <NavLink
            to={`/orgs/${organization.slug}/settings/members`}
            className={tabClass}
          >
            成员
          </NavLink>
        </nav>
      </header>
      <div className="pt-8">
        <Outlet />
      </div>
    </section>
  );
}
