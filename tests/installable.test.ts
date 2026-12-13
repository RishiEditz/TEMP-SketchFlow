// "Ships as web, Android and Windows" — checked from the outside: the Capacitor config, the Android
// manifest and the Electron entry point must agree with each other and with the web build.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');
const json = <T>(p: string): T => JSON.parse(read(p)) as T;

describe('Android (Capacitor)', () => {
  const cap = json<{ appId: string; appName: string; webDir: string }>('capacitor.config.json');

  it('points at the web build output and an app id', () => {
    expect(cap.webDir).toBe('dist');
    expect(cap.appId).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    expect(cap.appName.length).toBeGreaterThan(2);
  });

  it('the generated Android project uses that same app id', () => {
    const gradle = read('android/app/build.gradle');
    expect(gradle).toContain(`applicationId "${cap.appId}"`);
    // The namespace must match the Java/Kotlin package folder, otherwise the build fails.
    const ns = /namespace\s+"([^"]+)"/.exec(gradle)?.[1];
    expect(ns).toBe(cap.appId);
    const pkgPath = ns!.replace(/\./g, '/');
    const hasJava = existsSync(path.join(root, 'android', 'app', 'src', 'main', 'java', pkgPath));
    const hasKotlin = existsSync(path.join(root, 'android', 'app', 'src', 'main', 'kotlin', pkgPath));
    expect(hasJava || hasKotlin).toBe(true);
  });

  it('declares the permissions and features the app actually needs', () => {
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    // Saving exports and opening links.
    expect(manifest).toContain('android.permission.INTERNET');
    // The hardware back button is handled in-app (App.tsx → onAndroidBack).
    expect(manifest).toMatch(/android:name="\.MainActivity"/);
  });

  it('has a CI job that would catch a broken build', () => {
    const ci = read('.github/workflows/android.yml');
    expect(ci).toContain('npx cap sync android');
    expect(ci).toContain('assembleDebug');
  });
});

describe('Windows (Electron)', () => {
  it('loads the built web app and exposes a desktop save bridge', () => {
    const pkg = json<{ main: string; version: string; build?: { win?: { target?: string[] } } }>('electron/package.json');
    expect(pkg.main).toBeTypeOf('string');
    expect(existsSync(path.join(root, 'electron', pkg.main)), pkg.main).toBe(true);
    const main = read(path.join('electron', pkg.main));
    // Loads the web build (or the dev server), keeps the renderer sandboxed.
    expect(main).toMatch(/loadFile|loadURL/);
    expect(main).toMatch(/contextIsolation\s*:\s*true/);
    expect(main).toMatch(/nodeIntegration\s*:\s*false/);
    // The preload must expose exactly the API the app checks for (`window.desktop`).
    const preload = read('electron/preload.cjs');
    expect(preload).toContain('desktop');
    expect(preload).toMatch(/saveFile/);
    expect(preload).toMatch(/contextBridge\.exposeInMainWorld/);
  });

  it('targets an installer and a portable build', () => {
    const pkg = json<{ build?: { win?: { target?: Array<string | { target: string }> } } }>('electron/package.json');
    const targets = (pkg.build?.win?.target ?? []).map((t) => (typeof t === 'string' ? t : t.target)).join(' ');
    expect(targets).toMatch(/nsis/i);
    expect(targets).toMatch(/portable/i);
    expect(read('.github/workflows/windows.yml')).toContain('npm run dist:win');
  });
});

describe('one code base for all three targets', () => {
  it('the web build is self-contained and path-relative (works under a sub-path and file://)', () => {
    const vite = read('vite.config.ts');
    expect(vite).toMatch(/base:\s*process\.env\.VITE_BASE\s*\|\|\s*'\.\/'/);
    const index = read('index.html');
    expect(index).toContain('./manifest.webmanifest');
    expect(index).toContain('./brand/');
  });

  it('platform-specific behaviour is isolated in one module', () => {
    const files = ['src/pages/Export.tsx', 'src/pages/CodeEditor.tsx', 'src/lib/actions.ts'];
    for (const f of files) {
      // Saving goes through the adapter, never directly through a hand-rolled <a download>.
      expect(read(f), f).not.toMatch(/document\.createElement\('a'\)/);
    }
    // The adapter is what pages actually call.
    expect(read('src/pages/Export.tsx')).toMatch(/saveFile/);
    expect(read('src/pages/CodeEditor.tsx')).toMatch(/saveFile/);
    const platform = read('src/platform/index.ts');
    expect(platform).toContain('isElectron');
    expect(platform).toContain('Capacitor');
  });
});
