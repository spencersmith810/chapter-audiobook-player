import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: fileURLToPath(new URL('../chapter-audiobook-player', import.meta.url)),
  plugins: [
    {
      name: 'chapter-index-in-development',
      configureServer(server) {
        // Vite's fallback page otherwise masks the unchanged index in publicDir.
        server.middlewares.use((request, _response, next) => {
          if (request.url === '/' || request.url?.startsWith('/?')) {
            request.url = `/index.html${request.url.slice(1)}`;
          }
          next();
        });
      },
    },
    cloudflare(),
  ],
});
