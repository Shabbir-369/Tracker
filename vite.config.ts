import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Ensures `/dsa` and `/dsa/` always serve `public/dsa/index.html` as a full page load
 * during `vite dev` and `vite preview`, rather than falling back to the React SPA.
 */
function dsaStaticRedirectPlugin(): Plugin {
  return {
    name: 'dsa-static-route',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/dsa') {
          res.writeHead(302, { Location: '/dsa/' });
          res.end();
          return;
        }
        if (req.url === '/dsa/') {
          req.url = '/dsa/index.html';
        }
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/dsa') {
          res.writeHead(302, { Location: '/dsa/' });
          res.end();
          return;
        }
        if (req.url === '/dsa/') {
          req.url = '/dsa/index.html';
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), dsaStaticRedirectPlugin()],
  test: {
    exclude: ['e2e/**', 'node_modules/**'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
