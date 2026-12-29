import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Identificador único do build/deploy (uso interno na checagem de nova versão).
// Pode ser definido externamente (CI/Vercel); por padrão usa o SHA do commit ou um UUID.
const appVersion = process.env.ZUNO_BUILD_ID || process.env.VERCEL_GIT_COMMIT_SHA || randomUUID();

// Versão amigável exibida ao usuário. Pode ser configurada no CI/deploy via
// ZUNO_DISPLAY_VERSION; caso contrário usa a versão do package.json quando for
// uma versão semântica real (não "0.0.0").
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string };
const displayVersion = process.env.ZUNO_DISPLAY_VERSION || (pkg.version && pkg.version !== '0.0.0' ? pkg.version : '');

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
    __ZUNO_DISPLAY_VERSION__: JSON.stringify(displayVersion),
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
