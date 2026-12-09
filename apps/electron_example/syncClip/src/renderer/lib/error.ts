// Promise 拒绝原因是 unknown，统一转成 Error 才能安全读取 message 详见：https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Reference/Global_Objects/Error
export const toError = (cause: unknown) =>
  cause instanceof Error ? cause : new Error(String(cause));
