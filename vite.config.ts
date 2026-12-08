import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import http from 'node:http';
import path from 'path';
import type {Connect, Plugin} from 'vite';
import {defineConfig} from 'vite';

// Yerel anlatıcı (Ollama) için: /ollama/... isteklerini 127.0.0.1:11434'e aktarır.
// Ollama kapalıyken proxy hatası üretmeden temiz yanıt döndürür.
function createOllamaMiddleware(): Connect.NextHandleFunction {
  return (req, res) => {
    const targetPath = req.url && req.url.startsWith('/') ? req.url : `/${req.url ?? ''}`;
    const headers: http.OutgoingHttpHeaders = {...req.headers, host: '127.0.0.1:11434'};
    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: 11434,
        path: targetPath,
        method: req.method,
        headers,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers);
        proxyRes.pipe(res);
      },
    );

    proxyReq.on('error', () => {
      if (res.headersSent || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (targetPath.startsWith('/api/tags')) {
        res.statusCode = 200;
        res.end(JSON.stringify({models: [], offline: true}));
      } else {
        res.statusCode = 503;
        res.end(JSON.stringify({error: "Ollama'ya bağlanılamadı (127.0.0.1:11434)."}));
      }
    });

    req.on('aborted', () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq);
  };
}

function ollamaSafeProxyPlugin(): Plugin {
  const middleware = createOllamaMiddleware();
  return {
    name: 'ollama-safe-proxy',
    configureServer(server) {
      server.middlewares.use('/ollama', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/ollama', middleware);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      ollamaSafeProxyPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
