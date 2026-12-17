import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react()],
    base: '/',
    server: {
      port: 5176,
      strictPort: true,
      /* Dev only: API calls go to the backend through this server, so the browser stays same-origin. */
      proxy: { '/api': { target: env.VITE_API_PROXY_TARGET || 'http://localhost:5101', changeOrigin: true } },
    },
    build: {
      /* The text editor (CKEditor 5, ~1.1 MB) is its own chunk, loaded only by the website builder. */
      chunkSizeWarningLimit: 1200,
      /*
       * CKEditor's stylesheet uses nested CSS ("[dir=ltr] & {...}"), which the build rewrites with :is(). Vite's default
       * CSS target includes Chrome 87, which has no :is(), so the rewrite was skipped with one warning per rule. Chrome
       * 88 is the first version with :is(); the other browsers keep Vite's defaults.
       */
      cssTarget: ['chrome88', 'edge88', 'firefox78', 'safari14'],
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./tests/setup.ts'],
    },
  };
});
