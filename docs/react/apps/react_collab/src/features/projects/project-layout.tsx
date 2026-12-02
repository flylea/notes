import { Link, NavLink, Outlet, useParams } from "react-router";
import { findProject, organization } from "../../shared/data/demo";

const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive
    ? "rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white"
    : "rounded-md px-3 py-1.5 text-xs text-muted transition hover:bg-white";

export function ProjectLayout() {
  const { orgSlug = "", projectId = "" } = useParams<{
    orgSlug: string;
    projectId: string;
  }>();
  const project = findProject(projectId);

  if (!project || orgSlug !== organization.slug) {
    return (
      <section className="rounded-xl border border-line bg-panel p-8">
        <p className="font-mono text-xs tracking-[0.18em] text-accent uppercase">
          Project
        </p>
        <h1 className="mt-3 font-display text-3xl">找不到这个项目</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          项目可能已经归档，或者当前地址不属于这个组织。
        </p>
        <Link
          to={`/orgs/${orgSlug}/projects`}
          className="mt-6 inline-flex text-sm font-medium text-accent"
        >
          返回项目列表
        </Link>
      </section>
    );
  }

  return (
    <section>
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <Link
            to={`/orgs/${orgSlug}/projects`}
            className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase hover:text-accent"
          >
            ← Projects / {project.id}
          </Link>
          <h1 className="mt-2 font-display text-4xl">{project.name}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
            {project.summary}
          </p>
        </div>
        <nav
          className="flex flex-wrap gap-1 rounded-lg border border-line bg-panel p-1"
          aria-label="项目导航"
        >
          <NavLink to="board" className={tabClass}>
            看板
          </NavLink>
          <NavLink to={`/orgs/${orgSlug}/settings/members`} className={tabClass}>
            成员
          </NavLink>
        </nav>
      </header>
      <div className="pt-6">
        <Outlet />
      </div>
    </section>
  );
}
