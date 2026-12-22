import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Ships THIRD_PARTY_NOTICES.md (MIT notices of the ported shaders) with every build. */
const thirdPartyNotices = (): Plugin => ({
  name: 'third-party-notices',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'THIRD_PARTY_NOTICES.md', source: readFileSync('THIRD_PARTY_NOTICES.md', 'utf8') });
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), thirdPartyNotices()],
  build: {
    rollupOptions: {
      output: {
        // Keep /*! license notices of the ported shaders in the minified chunks.
        comments: { legal: true, annotation: false, jsdoc: false },
        // Long-lived vendor code in its own chunk (better caching, keeps the app chunk small).
        manualChunks(id: string) {
          if (/node_modules[\\/](react|react-dom|scheduler|zustand|framer-motion|motion-dom|motion-utils)[\\/]/.test(id)) return 'vendor';
          return undefined;
        },
      },
    },
  },
});
