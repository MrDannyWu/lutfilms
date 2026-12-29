import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const versionPath = path.resolve(__dirname, '../VERSION');
const appVersion = fs.existsSync(versionPath)
  ? fs.readFileSync(versionPath, 'utf-8').trim() || '1.0.0'
  : '1.0.0';

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    outDir: path.resolve(__dirname, '../backend/static'),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/jszip') || id.includes('node_modules/pako')) {
            return 'vendor-jszip';
          }
          if (id.includes('/src/profiles/') || id.includes('\\src\\profiles\\')) {
            return 'optical-profiles';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8765',
        changeOrigin: true,
      },
    },
  },
});
