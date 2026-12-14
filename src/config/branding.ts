import loadingVideo from './loading-video.json';

// Branding lives here. The name can be overridden with VITE_APP_NAME in .env.
// Logo files are in public/brand/ (mark-*.png = square SF mark, logo-full.png = mark + wordmark).
export const BRAND = {
  name: (import.meta.env.VITE_APP_NAME || 'SketchFlow').slice(0, 40),
  tagline: 'Sketch the flow. Get working software.',
  logo: './brand/mark-64.png',
  logoLarge: './brand/mark-192.png',
  logoFull: './brand/sketchflow-logo.png',
  version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0',
  /** Internal storage key. Kept from the earlier working name so existing projects are not lost. */
  storageKey: 'flowgenesis',
  fileExt: 'sketchflow',
  repoUrl: '',
  /** Loading animation (public/brand/sketchflow-loader.mp4, muted, looped). Centre/zoom: src/config/loading-video.json. */
  loadingVideo: { ...loadingVideo, available: typeof __HAS_LOADING_VIDEO__ === 'boolean' && __HAS_LOADING_VIDEO__ },
};
