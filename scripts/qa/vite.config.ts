import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 화면 검사 전용 서버: SDK 만 가짜로 바꾼다. 실행 — npx vite -c scripts/qa/vite.config.ts
export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  plugins: [react()],
  resolve: { alias: { '@apps-in-toss/web-framework': fileURLToPath(new URL('./sdk-stub.ts', import.meta.url)) } },
  server: { host: '127.0.0.1', port: 4622, strictPort: true },
});
