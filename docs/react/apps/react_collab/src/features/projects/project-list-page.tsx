import { Link, useParams } from "react-router";
import { projects } from "../../shared/data/demo";

export function ProjectListPage() {
  const { orgSlug = "" } = useParams<{ orgSlug: string }>();

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
            Project index
          </p>
          <h2 className="mt-2 font-display text-2xl">组织内项目</h2>
        </div>
        <p className="max-w-sm text-sm leading-6 text-muted">
          项目地址同时包含组织和项目 id，进入项目后再加载任务与成员边界。
        </p>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {projects.map((project) => (
          <Link
            key={project.id}
            to={`/orgs/${orgSlug}/projects/${project.id}/board`}
            className="rounded-xl border border-line bg-panel p-5 transition hover:border-accent/50"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-xl">{project.name}</h3>
              <span className="font-mono text-[10px] text-muted uppercase">
                {project.id}
              </span>
            </div>
            <p className="mt-2 text-sm leading-6 text-muted">{project.summary}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
