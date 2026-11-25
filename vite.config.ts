import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';

function serveSetsAndReferences(): Plugin {
  return {
    name: 'serve-sets-and-references',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url || '';

        // API to fetch set config directly
        if (url.startsWith('/api/config/')) {
          const setId = url.split('/api/config/')[1]?.split('?')[0];
          const configPath = path.join(process.cwd(), 'sets', `set${setId}`, 'config.json');

          if (fs.existsSync(configPath)) {
            try {
              const content = fs.readFileSync(configPath, 'utf-8');
              res.setHeader('Content-Type', 'application/json');
              res.end(content);
              return;
            } catch (err) {
              console.error('Error reading config:', err);
            }
          }
        }

        // Serve static assets from /sets and /referencias
        if (url.startsWith('/sets/') || url.startsWith('/referencias/')) {
          const decodedPath = decodeURIComponent(url.split('?')[0]);
          const resolvedPath = path.join(process.cwd(), decodedPath);

          // Check if direct file exists
          if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
            const ext = path.extname(resolvedPath).toLowerCase();
            const mimeTypes: Record<string, string> = {
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.png': 'image/png',
              '.webp': 'image/webp',
              '.svg': 'image/svg+xml',
              '.json': 'application/json'
            };
            res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
            return fs.createReadStream(resolvedPath).pipe(res);
          }

          // Try common image extensions if requested without extension
          const possibleExtensions = ['.jpg', '.png', '.jpeg', '.webp'];
          for (const ext of possibleExtensions) {
            const candidate = resolvedPath + ext;
            if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
              const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
              res.setHeader('Content-Type', mime);
              return fs.createReadStream(candidate).pipe(res);
            }
          }

          // If it's an image request and file doesn't exist yet, serve a friendly SVG placeholder
          const baseName = path.basename(decodedPath);
          const isMap = decodedPath.includes('/mapas/');
          const isRef = decodedPath.startsWith('/referencias/');
          const title = isRef ? `Referencia: ${baseName}` : isMap ? `Mapa de Atención #${baseName}` : `Imagen #${baseName}`;
          const color = isMap ? '#dc2626' : isRef ? '#059669' : '#2563eb';

          const placeholderSvg = `
            <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid meet">
              <rect width="600" height="600" fill="#f1f5f9" rx="16"/>
              <circle cx="300" cy="240" r="80" fill="${color}" opacity="0.12"/>
              <text x="300" y="250" font-family="sans-serif" font-size="44" fill="${color}" font-weight="bold" text-anchor="middle" dominant-baseline="middle">${isMap ? '🔥' : isRef ? '📖' : '🐕'}</text>
              <text x="300" y="360" font-family="sans-serif" font-size="24" fill="#1e293b" font-weight="bold" text-anchor="middle">${title}</text>
              <text x="300" y="400" font-family="sans-serif" font-size="16" fill="#64748b" text-anchor="middle">(Coloca el archivo real en ${decodedPath})</text>
            </svg>
          `.trim();

          res.setHeader('Content-Type', 'image/svg+xml');
          res.end(placeholderSvg);
          return;
        }

        next();
      });
    },
    closeBundle() {
      const distDir = path.resolve(process.cwd(), 'dist');
      if (fs.existsSync(distDir)) {
        const copyFolder = (srcDir: string, destDir: string) => {
          if (fs.existsSync(srcDir)) {
            fs.cpSync(srcDir, destDir, { recursive: true });
          }
        };
        copyFolder(path.resolve(process.cwd(), 'sets'), path.resolve(distDir, 'sets'));
        copyFolder(path.resolve(process.cwd(), 'referencias'), path.resolve(distDir, 'referencias'));
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), serveSetsAndReferences()],
  server: {
    port: 3000,
    host: true
  }
});
