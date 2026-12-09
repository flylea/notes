import { useCallback, useEffect, useRef, useState } from 'react';

// 对象状态只传要改的字段，省掉每次手动展开旧状态 详见：https://react.dev/reference/react/useState
export const useSetState = <T extends object>(initialState: T) => {
  const [state, setState] = useState<T>(initialState);
  const stateRef = useRef(state);

  // 在 effect 中同步 ref，避免 render body 中的副作用 详见：https://react.dev/reference/react/useRef
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // 函数式更新，连续 set 时也能拿到上一步合并后的结果 详见：https://react.dev/reference/react/useCallback
  const setRefState = useCallback(
    (newState: Partial<T> | ((prev: T) => Partial<T>)) => {
      setState((prevState) => {
        const partialState =
          typeof newState === 'function' ? newState(prevState) : newState;
        const merged = { ...prevState, ...partialState };

        return merged;
      });
    },
    [],
  );

  // 供事件回调里同步读取最近一次提交的状态，不触发额外渲染 详见：https://react.dev/reference/react/useRef
  const getRefState = useCallback(() => stateRef.current, []);

  return { state, setRefState, getRefState };
};
