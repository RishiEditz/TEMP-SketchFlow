// The offline service worker, exercised for real: public/sw.js is loaded into a sandbox with a
// stubbed Cache Storage and network, then installed, activated and asked for files while online and
// then offline. This is the guarantee that "offline" is not just a claim in the README.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const SCOPE = 'https://example.test/app/';
const CODE = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sw.js'), 'utf8');

// The worker runs in a VM without the DOM, so these minimal shapes stand in for Request/Response.
interface SRequest { url: string; method: string; mode: string }
interface SResponse { body: string | null; status: number; ok: boolean; headers: Record<string, string>; clone(): SResponse }

const Response = class implements SResponse {
  body: string | null;
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  constructor(body: string | null, init: { status?: number; headers?: Record<string, string> } = {}) {
    this.body = body;
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.headers = init.headers ?? {};
  }
  clone() { return new Response(this.body, { status: this.status, headers: this.headers }); }
} as unknown as { new (body: string | null, init?: { status?: number; headers?: Record<string, string> }): SResponse };

function makeWorker() {
  const caches = new Map<string, Map<string, SResponse>>();
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  let online = true;
  const requested: string[] = [];

  const cacheFor = async (name: string) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const store = caches.get(name)!;
    return {
      async addAll(urls: string[]) {
        for (const u of urls) {
          const r = await fetchStub(new Request(u) as unknown as SRequest);
          if (!r.ok) throw new Error(`addAll failed: ${u}`);
          store.set(u, r.clone());
        }
      },
      async put(req: SRequest | string, res: SResponse) { store.set(typeof req === 'string' ? new URL(req, SCOPE).href : req.url, res.clone()); },
      async match(req: SRequest | string) {
        const key = typeof req === 'string' ? new URL(req, SCOPE).href : req.url;
        return store.get(key)?.clone();
      },
    };
  };

  const fetchStub = async (req: SRequest) => {
    requested.push(req.url);
    if (!online) throw new TypeError('Failed to fetch');
    return new Response(`network:${req.url}`, { status: 200, headers: { 'content-type': 'text/html' } });
  };

  const self = {
    registration: { scope: SCOPE },
    location: { origin: 'https://example.test' },
    addEventListener(type: string, fn: (e: unknown) => void) { (listeners[type] ??= []).push(fn); },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };

  const Request = class implements SRequest {
    url: string;
    method: string;
    mode: string;
    constructor(input: SRequest | string) {
      if (typeof input === 'string') { this.url = new URL(input, SCOPE).href; this.method = 'GET'; this.mode = 'cors'; }
      else { this.url = input.url; this.method = input.method; this.mode = input.mode; }
    }
  };

  const context = vm.createContext({
    self, caches: {
      open: cacheFor,
      keys: async () => [...caches.keys()],
      delete: async (name: string) => caches.delete(name),
      match: async () => undefined,
    },
    fetch: fetchStub,
    Response,
    Request,
    URL,
    Promise,
    console,
    location: self.location,
  });
  vm.runInContext(CODE, context);

  const dispatch = async (type: string, event: Record<string, unknown>) => {
    let responded: Promise<SResponse> | undefined;
    const e: Record<string, unknown> = { ...event, waitUntil: (p: Promise<unknown>) => { responded = p as Promise<SResponse>; } };
    if (type === 'fetch') e.respondWith = (p: Promise<SResponse>) => { responded = p; };
    for (const fn of listeners[type] ?? []) fn(e);
    return responded;
  };

  const request = (url: string, mode: 'navigate' | 'cors' = 'cors') => Object.assign(new Request(url), { mode });

  return {
    dispatch,
    request,
    requested,
    caches,
    setOnline: (v: boolean) => { online = v; },
  };
}

describe('service worker (public/sw.js)', () => {
  it('caches the shell on install and clears old versions on activate', async () => {
    const w = makeWorker();
    await w.dispatch('install', {});
    expect([...w.caches.keys()]).toEqual(['sketchflow-v1']);
    const installed = [...w.caches.get('sketchflow-v1')!.keys()];
    expect(installed).toContain(`${SCOPE}index.html`);
    expect(installed).toContain(`${SCOPE}preview.html`);

    w.caches.set('sketchflow-v0', new Map()); // an older version left over
    await w.dispatch('activate', {});
    expect([...w.caches.keys()]).toEqual(['sketchflow-v1']);
  });

  it('serves asset requests while online, then from cache when the network is gone', async () => {
    const w = makeWorker();
    await w.dispatch('install', {});
    await w.dispatch('activate', {});
    const asset = `${SCOPE}assets/index-abc123.js`;

    const onlineRes = await w.dispatch('fetch', { request: w.request(asset) });
    expect((await onlineRes!).body).toBe(`network:${asset}`);

    w.setOnline(false);
    const offlineRes = await w.dispatch('fetch', { request: w.request(asset) });
    expect((await offlineRes!).body).toBe(`network:${asset}`);
  });

  it('keeps the app usable on a reload with no network', async () => {
    const w = makeWorker();
    await w.dispatch('install', {});
    await w.dispatch('activate', {});
    w.setOnline(false);
    // A navigation while offline must return the cached shell, not the browser error page.
    const nav = await w.dispatch('fetch', { request: w.request(`${SCOPE}#/flow`, 'navigate') });
    const res = await nav!;
    expect(res.status).toBe(200);
    expect(res.body).toContain('network:'); // the shell that was cached at install time
    // An asset that was never visited shows a helpful message instead of a silent hang.
    const missing = await w.dispatch('fetch', { request: w.request(`${SCOPE}assets/never-seen.js`) });
    expect((await missing!).status).toBe(503);
    expect((await missing!).body).toMatch(/Open SketchFlow once while online/);
    // The offline page returned for a navigation is itself useful.
    const navMiss = await w.dispatch('fetch', { request: w.request(`${SCOPE}other`, 'navigate') });
    expect((await navMiss!).status).toBe(200); // the cached shell, so the app still boots
  });

  it('never touches other origins, preview frames or non-GET requests', async () => {
    const w = makeWorker();
    await w.dispatch('install', {});
    const before = w.requested.length;
    expect(await w.dispatch('fetch', { request: w.request('https://api.web3forms.com/submit') })).toBeUndefined();
    expect(await w.dispatch('fetch', { request: w.request(`${SCOPE}sw.js`) })).toBeUndefined();
    const post = Object.assign(w.request(`${SCOPE}anything`), { method: 'POST' });
    expect(await w.dispatch('fetch', { request: post })).toBeUndefined();
    expect(w.requested.length).toBe(before); // no network traffic was generated either
  });
});

describe('installable web app', () => {
  it('ships a manifest whose icons and start page really exist', () => {
    const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
    const manifest = JSON.parse(readFileSync(path.join(root, 'public', 'manifest.webmanifest'), 'utf8'));
    expect(manifest.name).toBe('SketchFlow');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of manifest.icons) {
      expect(icon.src.startsWith('./'), icon.src).toBe(true);
      expect(existsSync(path.join(root, 'public', icon.src.replace('./', ''))), icon.src).toBe(true);
    }
    // Linked from the app shell, otherwise browsers never offer to install it.
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    expect(html).toContain('manifest.webmanifest');
  });
});
