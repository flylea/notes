/// <reference types="@electron-forge/plugin-vite/forge-vite-env" />
declare module '*.css';

// 由 vite.renderer.config.mts 从 package.json 注入 详见：https://vite.dev/config/shared-options#define
declare const __APP_NAME__: string;
