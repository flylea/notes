import { useCallback, useEffect, useRef } from 'react';
import { toError } from '@/lib/error';
import { useSetState } from './useSetState';

interface IpcState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
}

// 把一次 IPC 请求的 loading/error/data 收在一起，页面不用重复写状态机 详见：https://react.dev/reference/react/useState
export const useIpc = <Args extends unknown[], Result>(
  action: (...args: Args) => Promise<Result>,
) => {
  const { state, setRefState } = useSetState<IpcState<Result>>({
    data: null,
    error: null,
    loading: false,
  });

  // action 放 ref 里，execute 才能保持稳定引用，同时总调用到最新函数 详见：https://react.dev/reference/react/useRef
  const actionRef = useRef(action);
  useEffect(() => {
    actionRef.current = action;
  }, [action]);

  // 每次调用领一个编号，只允许最后一次写状态，避免旧响应覆盖新响应 详见：https://react.dev/reference/react/useRef
  const requestIdRef = useRef(0);

  // execute 保持稳定，方便直接放进 useEffect 依赖或传给子组件 详见：https://react.dev/reference/react/useCallback
  const execute = useCallback(
    async (...args: Args) => {
      const requestId = ++requestIdRef.current;
      const isLatest = () => requestId === requestIdRef.current;

      setRefState({ loading: true, error: null });

      // 包一层 async：同步抛错也会变成 rejected，避免 loading 卡住 详见：https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Statements/async_function
      // 用 allSettled 接住失败结果，不写 try/catch，loading 一定能关掉 详见：https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Promise/allSettled
      const [result] = await Promise.allSettled([
        (async () => actionRef.current(...args))(),
      ]);

      if (result.status === 'rejected') {
        const nextError = toError(result.reason);

        if (isLatest()) {
          setRefState({ loading: false, error: nextError });
        }

        throw nextError;
      }

      if (isLatest()) {
        setRefState({ loading: false, data: result.value });
      }

      return result.value;
    },
    [setRefState],
  );

  return { ...state, execute };
};
