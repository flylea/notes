import { Link, useParams } from "react-router";
import {
  findTask,
  taskStatusLabels,
  type TaskStatus,
} from "../../shared/data/demo";

export function TaskDetailPage() {
  const { orgSlug = "", projectId = "", taskId = "" } = useParams<{
    orgSlug: string;
    projectId: string;
    taskId: string;
  }>();
  const task = findTask(taskId);

  if (!task || task.projectId !== projectId) {
    return (
      <section className="rounded-xl border border-line bg-panel p-8">
        <p className="font-mono text-xs tracking-[0.18em] text-accent uppercase">
          Task
        </p>
        <h1 className="mt-3 font-display text-3xl">找不到这条任务</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          任务可能已经删除，或者地址中的项目 id 与任务不匹配。
        </p>
        <Link
          to={`/orgs/${orgSlug}/projects/${projectId}/board`}
          className="mt-6 inline-flex text-sm font-medium text-accent"
        >
          返回任务看板
        </Link>
      </section>
    );
  }

  return (
    <article className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <section className="rounded-xl border border-line bg-panel p-6">
        <p className="font-mono text-[10px] tracking-[0.18em] text-muted uppercase">
          Task / {task.id}
        </p>
        <h1 className="mt-2 font-display text-3xl">{task.title}</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          这是任务详情路由。后续章节会把评论、附件和活动记录接到同一条任务范围链上。
        </p>
        <Link
          to={`/orgs/${orgSlug}/projects/${projectId}/board?status=${task.status}`}
          className="mt-6 inline-flex rounded-md border border-line px-3 py-2 text-sm text-ink transition hover:border-accent/50"
        >
          回到当前状态列
        </Link>
      </section>

      <aside className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-display text-xl">任务范围</h2>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">组织</dt>
            <dd className="font-mono text-xs">{orgSlug}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">项目</dt>
            <dd className="font-mono text-xs">{projectId}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">状态</dt>
            <dd>{taskStatusLabels[task.status]}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">负责人</dt>
            <dd>{task.assignee}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">版本</dt>
            <dd>{task.version}</dd>
          </div>
        </dl>
        <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted">
          任务状态类型是{" "}
          <code>{task.status satisfies TaskStatus}</code>。后续写入时，旧版本号会和
          数据库中的 version 比较。
        </p>
      </aside>
    </article>
  );
}
