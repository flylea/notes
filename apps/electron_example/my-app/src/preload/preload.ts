import { exposeApi } from './api';

// preload 在页面脚本之前执行，这里完成 window.api 的注入 详见：https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
exposeApi();
