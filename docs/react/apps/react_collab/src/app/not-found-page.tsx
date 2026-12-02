import { Link, useLocation } from "react-router";

export function NotFoundPage() {
  const location = useLocation();

  return (
    <section className="rounded-xl border border-line bg-panel p-8">
      <p className="font-mono text-xs tracking-[0.18em] text-accent uppercase">
        Route missing
      </p>
      <h1 className="mt-3 font-display text-3xl">这个地址没有对应页面</h1>
      <p className="mt-3 max-w-xl text-sm leading-6 text-muted">
        <code>{location.pathname}</code> 没有匹配到组织、项目或任务。先回到组织概览，
        再从可见的项目入口重新进入。
      </p>
      <Link
        to="/orgs/xiamen"
        className="mt-6 inline-flex rounded-md bg-accent px-4 py-2 text-sm font-medium text-white"
      >
        返回组织概览
      </Link>
    </section>
  );
}
