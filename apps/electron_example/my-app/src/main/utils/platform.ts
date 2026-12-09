type Platform = NodeJS.Platform;

// 平台判断集中在这里，业务代码不直接写 process.platform，方便统一修改和测试 详见：https://nodejs.org/api/process.html#processplatform
export const getPlatform = (target: Platform) => process.platform === target;

// 语义化包装，调用处比 getPlatform('darwin') 更好读，平台取值见上一条 详见：https://nodejs.org/api/process.html#processplatform
export const isMac = () => getPlatform('darwin');

// 语义化包装，调用处比 getPlatform('win32') 更好读，平台取值见上一条 详见：https://nodejs.org/api/process.html#processplatform
export const isWindows = () => getPlatform('win32');

// 语义化包装，调用处比 getPlatform('linux') 更好读，平台取值见上一条 详见：https://nodejs.org/api/process.html#processplatform
export const isLinux = () => getPlatform('linux');
