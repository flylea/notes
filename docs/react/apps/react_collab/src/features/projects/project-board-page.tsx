import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
  members,
  taskStatuses,
  taskStatusLabels,
  tasks as seedTasks,
  type TaskStatus,
} from "../../shared/data/demo";
import { taskKeys } from "../../shared/query/query-keys";

const isTaskStatus = (value: string): value is TaskStatus =>
  taskStatuses.includes(value as TaskStatus);

export function ProjectBoardPage() {
  const { orgSlug = "", projectId = "" } = useParams<{
    orgSlug: string;
    projectId: string;
  }>();
  const [tasks, setTasks] = useState(seedTasks);
  const [searchParams, setSearchParams] = useSearchParams();

  const statusParam = searchParams.get("status") ?? "all";
  const assignee = searchParams.get("assignee") ?? "all";
  const status = isTaskStatus(statusParam) ? statusParam : "all";
  const queryKey = taskKeys.list(orgSlug, projectId, {
    ...(status === "all" ? {} : { status }),
    ...(assignee === "all" ? {} : { assignee }),
  });

  const visibleTasks = tasks.filter(
    (task) =>
      task.projectId === projectId &&
      (status === "all" || task.status === status) &&
      (assignee === "all" || task.assignee === assignee),
  );

  function updateFilter(key: "status" | "assignee", value: string) {
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  }

  function moveTask(taskId: string) {
    setTasks((current) =>
      current.map((task) =>
        task.id === taskId
          ? {
              ...task,
              status: task.status === "review" ? "done" : "review",
              version: task.version + 1,
            }
          : task,
      ),
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_260px]">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted uppercase">
              Board / URL state
            </p>
            <h2 className="mt-2 font-display text-2xl">任务看板</h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-muted">
            状态和负责人写进搜索参数。刷新、分享或后退时，筛选条件会随地址恢复。
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-3">
          <span className="font-mono text-[10px] tracking-wide text-muted uppercase">
            Status
          </span>
          <div className="flex flex-wrap gap-1">
            <FilterButton
              active={status === "all"}
              onClick={() => updateFilter("status", "all")}
            >
              全部
            </FilterButton>
            {taskStatuses.map((item) => (
              <FilterButton
                key={item}
                active={status === item}
                onClick={() => updateFilter("status", item)}
              >
                {taskStatusLabels[item]}
              </FilterButton>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-xs text-muted">
            负责人
            <select
              value={assignee}
              onChange={(event) => updateFilter("assignee", event.target.value)}
              className="rounded-md border border-line bg-white px-2 py-1.5 text-xs text-ink"
            >
              <option value="all">全部</option>
              {members.map((member) => (
                <option key={member.id} value={member.name}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {taskStatuses.map((columnStatus) => {
            const columnTasks = visibleTasks.filter(
              (task) => task.status === columnStatus,
            );
            return (
              <div
                key={columnStatus}
                className="rounded-xl border border-line bg-panel p-3"
              >
                <h2 className="font-mono text-xs tracking-wide text-muted uppercase">
                  {columnStatus}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  {taskStatusLabels[columnStatus]} · {columnTasks.length}
                </p>
                <div className="mt-3 space-y-2">
                  {columnTasks.map((task) => (
                    <article
                      key={task.id}
                      className="rounded-lg border border-line bg-white p-3 shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => moveTask(task.id)}
                        className="w-full text-left text-sm font-medium leading-5 transition hover:text-accent"
                      >
                        {task.title}
                      </button>
                      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-muted">
                        <span>{task.assignee}</span>
                        <Link
                          to={`/orgs/${orgSlug}/projects/${projectId}/tasks/${task.id}`}
                          className="font-medium text-accent"
                        >
                          详情
                        </Link>
                      </div>
                    </article>
                  ))}
                  {columnTasks.length === 0 && (
                    <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-xs text-muted">
                      当前筛选下没有任务
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="h-fit rounded-xl border border-line bg-panel p-4 xl:sticky xl:top-6">
        <p className="font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
          Query scope
        </p>
        <h2 className="mt-2 font-display text-xl">缓存键随范围变化</h2>
        <p className="mt-2 text-xs leading-5 text-muted">
          同一个任务列表在不同组织、项目和筛选条件下必须是不同的缓存身份。
        </p>
        <code className="mt-3 block break-all rounded-lg bg-canvas p-3 text-[11px] leading-5 text-ink">
          {JSON.stringify(queryKey)}
        </code>
        <div className="mt-4 border-t border-line pt-3 text-xs leading-5 text-muted">
          当前地址还包含组织 <code>{orgSlug}</code> 和项目{" "}
          <code>{projectId}</code>。URL 负责范围，服务端仍然负责授权。
        </div>
      </aside>
    </div>
  );
}

type FilterButtonProps = {
  active: boolean;
  children: string;
  onClick: () => void;
};

function FilterButton({ active, children, onClick }: FilterButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        active
          ? "rounded-md bg-accent px-2.5 py-1.5 text-xs font-medium text-white"
          : "rounded-md px-2.5 py-1.5 text-xs text-muted transition hover:bg-canvas"
      }
    >
      {children}
    </button>
  );
}
