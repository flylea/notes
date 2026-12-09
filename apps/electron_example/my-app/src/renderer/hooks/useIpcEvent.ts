import { useEffect, useEffectEvent } from 'react';

// 订阅只建立一次；listener 交给 useEffectEvent，始终拿到最新的 props/state 详见：https://react.dev/reference/react/useEffectEvent
export const useIpcEvent = <T>(
  subscribe: (listener: (value: T) => void) => () => void,
  listener: (value: T) => void,
) => {
  const onEvent = useEffectEvent(listener);

  // effect 的返回值就是取消订阅函数，卸载或 subscribe 变化时自动清理 详见：https://react.dev/reference/react/useEffect
  useEffect(() => subscribe((value) => onEvent(value)), [subscribe]);
};
