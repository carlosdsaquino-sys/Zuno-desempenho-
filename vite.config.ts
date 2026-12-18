import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { randomUUID } from 'node:crypto';

// Identificador único do build/deploy. Pode ser definido externamente (CI/Vercel);
// por padrão usa o SHA do commit ou um UUID recém-gerado.
const appVersion = process.env.ZUNO_BUILD_ID || process.env.VERCEL_GIT_COMMIT_SHA || randomUUID();

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'zuno-version-manifest',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ version: appVersion }),
        });
      },
    },
  ],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
