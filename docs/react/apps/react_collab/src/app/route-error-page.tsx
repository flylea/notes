import {
  isRouteErrorResponse,
  useNavigate,
  useRouteError,
} from "react-router";

export function RouteErrorPage() {
  const error = useRouteError();
  const navigate = useNavigate();

  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <section className="rounded-xl border border-line bg-panel p-8">
        <p className="font-mono text-xs tracking-[0.18em] text-accent uppercase">
          404
        </p>
        <h1 className="mt-3 font-display text-3xl">资源不存在或无权访问</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          地址可能已经失效，也可能不属于当前账号。两种情况都回到组织入口处理。
        </p>
        <button
          type="button"
          onClick={() => navigate("/orgs/xiamen")}
          className="mt-6 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white"
        >
          返回组织概览
        </button>
      </section>
    );
  }

  return (
    <section role="alert" className="rounded-xl border border-line bg-panel p-8">
      <p className="font-mono text-xs tracking-[0.18em] text-accent uppercase">
        Route error
      </p>
      <h1 className="mt-3 font-display text-3xl">页面加载失败</h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        先重试当前路由；如果仍然失败，再检查网络、会话和数据权限。
      </p>
      <button
        type="button"
        onClick={() => navigate(0)}
        className="mt-6 rounded-md bg-accent px-4 py-2 text-sm font-medium text-white"
      >
        重新加载
      </button>
    </section>
  );
}
