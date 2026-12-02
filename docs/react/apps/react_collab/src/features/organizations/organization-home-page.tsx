import { Link, useParams } from "react-router";
import { members, projects } from "../../shared/data/demo";

export function OrganizationHomePage() {
  const { orgSlug = "" } = useParams<{ orgSlug: string }>();

  return (
    <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      <section>
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Active projects
            </p>
            <h2 className="mt-2 font-display text-2xl">正在协作的项目</h2>
          </div>
          <Link
            to={`/orgs/${orgSlug}/projects`}
            className="text-sm font-medium text-accent"
          >
            查看全部
          </Link>
        </div>
        <div className="mt-4 grid gap-3">
          {projects.map((project) => (
            <Link
              key={project.id}
              to={`/orgs/${orgSlug}/projects/${project.id}/board`}
              className="rounded-xl border border-line bg-panel p-5 transition hover:-translate-y-0.5 hover:border-accent/50"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-xl">{project.name}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">
                    {project.summary}
                  </p>
                </div>
                <span className="rounded-full bg-accent-soft px-2.5 py-1 font-mono text-[10px] text-accent">
                  {project.status}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <aside className="rounded-xl border border-line bg-panel p-5">
        <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
          Members
        </p>
        <h2 className="mt-2 font-display text-2xl">团队成员</h2>
        <ul className="mt-4 divide-y divide-line">
          {members.map((member) => (
            <li key={member.id} className="flex items-center justify-between py-3">
              <span className="text-sm">{member.name}</span>
              <span className="font-mono text-[10px] text-muted uppercase">
                {member.role} / {member.projectRole}
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
