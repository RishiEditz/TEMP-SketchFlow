// Tiny in-browser module bundler used for previews and the console runner.
// Each JS/TS/JSX/TSX file is compiled with Sucrase to CommonJS and wrapped in a module registry.
// Bare imports are only allowed when an "external" shim is provided (React UMD, Node shims, …).

import { transform } from 'sucrase';

export class BundleError extends Error {
  constructor(message: string, public file?: string) { super(message); }
}

const CODE_EXT = /\.(m?jsx?|tsx?)$/i;
const EXTS = ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '/index.js', '/index.jsx', '/index.ts', '/index.tsx'];

export function normalise(p: string) {
  const out: string[] = [];
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

/** npm packages that are packaged into the project but loaded from a CDN at preview time. */
export const CDN_PACKAGES: Record<string, string> = {
  react: 'https://cdn.jsdelivr.net/npm/react@18.3.1/umd/react.production.min.js',
  'react-dom': 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js',
  'react-dom/client': 'https://cdn.jsdelivr.net/npm/react-dom@18.3.1/umd/react-dom.production.min.js',
};

/** Package name of a bare import ("react-dom/client" → "react-dom"). */
export function packageOf(spec: string): string {
  return spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
}

export interface MissingDependencies { packages: string[]; previewable: boolean; message: string }

/**
 * Reports npm packages a project imports that the sandboxed preview cannot load. React is served
 * from the bundled UMD build (offline); anything else would need a CDN or a build step, so the
 * preview says so instead of showing a blank page.
 */
export function missingDependencies(files: Record<string, string>, entry?: string): MissingDependencies {
  const entryPath = entry ?? Object.keys(files).find((f) => /\.(m?jsx?|tsx?)$/.test(f)) ?? '';
  // No JS entry at all = a static site: there are no imports to resolve, so
  // nothing can be missing and the preview is not blocked.
  if (!entryPath) return { packages: [], previewable: true, message: '' };
  const roots = reachable(files, entryPath);
  const found = new Set<string>();
  for (const path of roots) {
    const code = files[path];
    if (!code) continue;
    const re = /(?:^|\n)\s*(?:import[^;'"]*?from\s*|import\s*|require\()\s*['"]([^'"./][^'"]*)['"]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(code))) found.add(packageOf(m[1]));
  }
  // Node built-ins are provided by the runner's shims (see run/console.ts), not by npm.
  const missing = [...found].filter((p) => !(p in CDN_PACKAGES) && !p.startsWith('node:') && !['react-dom/client', 'react/jsx-runtime', 'fs', 'readline', 'path', 'os', 'process'].includes(p));
  return {
    packages: missing.sort(),
    previewable: missing.length === 0,
    message: missing.length
      ? `The live preview runs in the browser and cannot install npm packages, so ${missing.join(', ')} cannot be loaded here. Open the code, or download the ZIP and run \`npm install && npm run dev\` — that works.`
      : '',
  };
}

export function dirname(p: string) {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
}

export function resolvePath(files: Record<string, string>, from: string, spec: string): string | null {
  const base = spec.startsWith('/') ? normalise(spec) : normalise(`${dirname(from)}/${spec}`);
  for (const e of EXTS) if (files[base + e] !== undefined) return base + e;
  // allow `import x from './file.js'` when the real file is .ts / .tsx
  const noExt = base.replace(/\.(m?js|jsx)$/, '');
  for (const e of ['.ts', '.tsx']) if (files[noExt + e] !== undefined) return noExt + e;
  return null;
}

function compile(path: string, code: string): string {
  const isTs = /\.tsx?$/i.test(path);
  const isJsx = /\.(jsx|tsx)$/i.test(path) || (/\.js$/i.test(path) && /<[A-Za-z][^>]*>/.test(code) && /return\s*\(/.test(code));
  const prepared = code
    .replace(/\bimport\.meta\.env\b/g, '__FG_ENV__')
    .replace(/\bimport\.meta\.url\b/g, '"about:blank"')
    .replace(/\bimport\.meta\b/g, '({})');
  try {
    return transform(prepared, {
      transforms: ['imports', ...(isTs ? (['typescript'] as const) : []), ...(isJsx ? (['jsx'] as const) : [])],
      jsxRuntime: 'automatic',
      production: true,
      filePath: path,
    }).code;
  } catch (e) {
    throw new BundleError(`${path}: ${e instanceof Error ? e.message : String(e)}`, path);
  }
}

/** Collects all files reachable from the entry (static imports and require calls). */
function reachable(files: Record<string, string>, entry: string): string[] {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (!CODE_EXT.test(f)) continue;
    const src = files[f];
    const re = /(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (!spec || !(spec.startsWith('.') || spec.startsWith('/'))) continue;
      const r = resolvePath(files, f, spec);
      if (r) stack.push(r);
    }
  }
  return [...seen];
}

export interface BundleOptions {
  /** Map of bare module names to JS expressions that evaluate to the module object. */
  externals: Record<string, string>;
  /** Environment variables exposed as import.meta.env. */
  env?: Record<string, string>;
  /** How to handle CSS imports: inject <style> (browser) or ignore (worker). */
  css: 'inject' | 'ignore';
}

export function bundle(files: Record<string, string>, entryIn: string, opts: BundleOptions): string {
  const entry = normalise(entryIn);
  if (files[entry] === undefined) throw new BundleError(`Entry file "${entry}" not found.`);
  const defs: string[] = [];
  for (const path of reachable(files, entry)) {
    const src = files[path];
    let body: string;
    if (CODE_EXT.test(path)) body = compile(path, src);
    else if (/\.css$/i.test(path)) body = opts.css === 'inject' ? `var s=document.createElement('style');s.setAttribute('data-file',${JSON.stringify(path)});s.textContent=${JSON.stringify(src)};document.head.appendChild(s);` : '';
    else if (/\.json$/i.test(path)) body = `module.exports=${(() => { try { return JSON.stringify(JSON.parse(src)); } catch { throw new BundleError(`${path}: invalid JSON`, path); } })()};`;
    else body = `module.exports=${JSON.stringify(src)};`;
    defs.push(`${JSON.stringify(path)}:function(module,exports,require){${body}\n}`);
  }
  const ext = Object.entries(opts.externals).map(([k, v]) => `${JSON.stringify(k)}:function(){return ${v};}`).join(',');
  return `(function(){
var __FG_ENV__=${JSON.stringify({ MODE: 'development', DEV: true, PROD: false, BASE_URL: './', ...(opts.env ?? {}) })};
var defs={${defs.join(',\n')}};
var externals={${ext}};
var cache={};var extCache={};
function norm(p){var o=[];p.split('/').forEach(function(s){if(!s||s==='.')return;if(s==='..')o.pop();else o.push(s);});return o.join('/');}
function dir(p){var i=p.lastIndexOf('/');return i<0?'':p.slice(0,i);}
var EXTS=${JSON.stringify(EXTS)};
function resolve(from,spec){var b=spec.charAt(0)==='/'?norm(spec):norm(dir(from)+'/'+spec);for(var i=0;i<EXTS.length;i++){if(defs[b+EXTS[i]])return b+EXTS[i];}var n=b.replace(/\\.(m?js|jsx)$/,'');if(defs[n+'.ts'])return n+'.ts';if(defs[n+'.tsx'])return n+'.tsx';return null;}
function load(p){if(cache[p])return cache[p].exports;var m={exports:{}};cache[p]=m;defs[p](m,m.exports,function(r){return req(p,r);});return m.exports;}
function req(from,r){if(Object.prototype.hasOwnProperty.call(externals,r)){if(!extCache[r])extCache[r]=externals[r]();return extCache[r];}if(r.charAt(0)!=='.'&&r.charAt(0)!=='/'){throw new Error('Package "'+r+'" is not available in the in-app runner. Install dependencies and run the project locally to use it.');}var p=resolve(from,r);if(!p)throw new Error('Cannot find module "'+r+'" imported from '+from);return load(p);}
load(${JSON.stringify(entry)});
})();`;
}
