import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pkg = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8'),
) as { name: string; productName?: string };

export default defineConfig({
  // 应用名从 package.json 读取，构建时直接替换成常量，运行时不额外请求 详见：https://vite.dev/config/shared-options#define
  define: {
    __APP_NAME__: JSON.stringify(pkg.productName ?? pkg.name),
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src/renderer'),
      '@shared': path.resolve(import.meta.dirname, 'src/shared'),
    },
  },
});
