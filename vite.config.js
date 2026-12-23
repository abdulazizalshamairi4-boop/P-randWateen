import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.join(rootDir, 'client');
const distDir = path.join(rootDir, 'dist');

const FONT_FILES = [
  ['@fontsource/amiri', 'amiri-arabic-400-normal.woff2'],
  ['@fontsource/amiri', 'amiri-arabic-700-normal.woff2'],
  ['@fontsource/amiri', 'amiri-latin-400-normal.woff2'],
  ['@fontsource/amiri', 'amiri-latin-700-normal.woff2'],
  ['@fontsource/cairo', 'cairo-arabic-400-normal.woff2'],
  ['@fontsource/cairo', 'cairo-arabic-500-normal.woff2'],
  ['@fontsource/cairo', 'cairo-arabic-600-normal.woff2'],
  ['@fontsource/cairo', 'cairo-arabic-700-normal.woff2'],
  ['@fontsource/cairo', 'cairo-latin-400-normal.woff2'],
  ['@fontsource/cairo', 'cairo-latin-500-normal.woff2'],
  ['@fontsource/cairo', 'cairo-latin-600-normal.woff2'],
  ['@fontsource/cairo', 'cairo-latin-700-normal.woff2'],
  ['@fontsource/aref-ruqaa', 'aref-ruqaa-arabic-700-normal.woff2'],
  ['@fontsource/aref-ruqaa', 'aref-ruqaa-latin-700-normal.woff2'],
  ['@fontsource/reem-kufi', 'reem-kufi-arabic-500-normal.woff2'],
  ['@fontsource/reem-kufi', 'reem-kufi-arabic-600-normal.woff2'],
  ['@fontsource/reem-kufi', 'reem-kufi-arabic-700-normal.woff2'],
  ['@fontsource/reem-kufi', 'reem-kufi-latin-600-normal.woff2'],
  ['@fontsource/reem-kufi', 'reem-kufi-latin-700-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-arabic-400-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-arabic-500-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-arabic-700-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-latin-400-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-latin-500-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-latin-700-normal.woff2'],
];

/** Copies self-hosted font files from @fontsource into dist/fonts (no CDN). */
function copyFontsPlugin() {
  return {
    name: 'wateen-copy-fonts',
    closeBundle() {
      const outDir = path.join(distDir, 'fonts');
      fs.mkdirSync(outDir, { recursive: true });
      for (const [pkg, file] of FONT_FILES) {
        const source = path.join(rootDir, 'node_modules', pkg, 'files', file);
        if (!fs.existsSync(source)) {
          // eslint-disable-next-line no-console
          console.warn(`[fonts] missing font file: ${pkg}/${file}`);
          continue;
        }
        fs.copyFileSync(source, path.join(outDir, file));
      }
    },
  };
}

export default defineConfig({
  root: clientDir,
  publicDir: path.join(clientDir, 'public'),
  plugins: [copyFontsPlugin()],
  build: {
    outDir: distDir,
    emptyOutDir: true,
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        index: path.join(clientDir, 'index.html'),
        products: path.join(clientDir, 'products.html'),
        product: path.join(clientDir, 'product.html'),
        favorites: path.join(clientDir, 'favorites.html'),
        checkout: path.join(clientDir, 'checkout.html'),
        success: path.join(clientDir, 'success.html'),
        login: path.join(clientDir, 'login.html'),
        account: path.join(clientDir, 'account.html'),
      },
    },
  },
  server: {
    port: 5173,
  },
});
