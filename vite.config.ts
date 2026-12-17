/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync, readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Loading animation: the supplied reveal video lives at public/brand/sketchflow-loader.mp4 and is
// used automatically (startup splash + in-app loading screen). The static logo stays in the HTML so
// CSS can fall back to it for prefers-reduced-motion or video failure.
// Centre and zoom are set in src/config/loading-video.json.
const hasLoadingVideo = existsSync(new URL('./public/brand/sketchflow-loader.mp4', import.meta.url));
const video = JSON.parse(readFileSync(new URL('./src/config/loading-video.json', import.meta.url), 'utf8'));
const loadingVideoPlugin = {
  name: 'sketchflow-loading-video',
  transformIndexHtml(html: string) {
    if (!hasLoadingVideo) return html;
    const style = `height:${100 * video.zoom}%;transform:translate(-${video.focusX}%,-${video.focusY}%)`;
    return html
      .replace(
        /<img src="\.\/brand\/logo-full\.png"[^>]*\/>/,
        `<img class="sf-splash-logo" src="./brand/sketchflow-logo.png" alt="" width="240" height="240" /><div class="sf-video" style="width:${video.size}px;height:${video.size}px"><video src="${video.src}" autoplay muted loop playsinline preload="auto" aria-hidden="true" style="${style}"></video></div>`,
      )
      .replace('</body>', '<script src="./splash-video.js" defer></script></body>');
  },
};

// Relative base ('./') works for GitHub Pages project sites, Electron (app://) and Capacitor alike,
// because routing is hash-based. Override with VITE_BASE if you need an absolute base.
export default defineConfig({
  base: process.env.VITE_BASE || './',
  plugins: [react(), tailwindcss(), loadingVideoPlugin],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __HAS_LOADING_VIDEO__: JSON.stringify(hasLoadingVideo) },
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, watch: { ignored: ['**/android/**', '**/electron/**', '**/dist/**', '**/tests/**'] } },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    // Largest chunk is WebLLM (~6 MB); it is lazy-loaded only when the user chooses to load a local model.
    chunkSizeWarningLimit: 7000,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          flow: ['@xyflow/react'],
          // Heavy, optional engines: each stays in its own chunk and is only downloaded when the
          // feature that needs it is opened (local AI, ML weights, OCR).
          llm: ['@mlc-ai/web-llm'],
          ml: ['sucrase', 'jszip'],
          editor: [
            'codemirror', '@codemirror/state', '@codemirror/view', '@codemirror/commands', '@codemirror/language',
            '@codemirror/search', '@codemirror/lint', '@codemirror/lang-javascript', '@codemirror/lang-python',
            '@codemirror/lang-html', '@codemirror/lang-css', '@codemirror/lang-json', '@codemirror/lang-markdown',
            '@codemirror/theme-one-dark',
          ],
        },
      },
    },
  },
  test: {
    // node by default; UI tests opt into jsdom with a `@vitest-environment jsdom` docblock.
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // Process CSS so `?raw` imports return the real stylesheet text (the generated apps embed it).
    css: true,
  },
});
