import { lazy, Suspense, useEffect } from 'react';
import { LoadingScreen } from './components/Loading';
import { lazyWithReload, setBeforeReload } from './lib/chunkReload';
import { useApp } from './store/app';
import { useRoute, navigate, navigateOnce } from './lib/router';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { openModals } from './components/ui';
import { initEvolve } from './evolve/stats';
import { onAndroidBack, exitApp } from './platform';
import { onStorageModeChange } from './lib/db';
import Dashboard from './pages/Dashboard';

// Save pending edits before an automatic reload for a new version.
setBeforeReload(() => useApp.getState().saveNow());

const Assistant = lazy(lazyWithReload(() => import('./pages/Assistant')));
const NewProject = lazy(lazyWithReload(() => import('./pages/NewProject')));
const Projects = lazy(lazyWithReload(() => import('./pages/Projects')));
const FlowEditor = lazy(lazyWithReload(() => import('./pages/FlowEditor')));
const Sketch = lazy(lazyWithReload(() => import('./pages/Sketch')));
const CodeEditor = lazy(lazyWithReload(() => import('./pages/CodeEditor')));
const Preview = lazy(lazyWithReload(() => import('./pages/Preview')));
const ExportPage = lazy(lazyWithReload(() => import('./pages/Export')));
const SettingsPage = lazy(lazyWithReload(() => import('./pages/Settings')));
const Feedback = lazy(lazyWithReload(() => import('./pages/Feedback')));
const About = lazy(lazyWithReload(() => import('./pages/About')));
const SiteBuilder = lazy(lazyWithReload(() => import('./pages/SiteBuilder')));
const MLBuilder = lazy(lazyWithReload(() => import('./pages/MLBuilder')));
const AppBuilder = lazy(lazyWithReload(() => import('./pages/AppBuilder')));

const ROUTES: Record<string, React.ComponentType> = {
  '/': Dashboard,
  '/assistant': Assistant,
  '/new': NewProject,
  '/site': SiteBuilder,
  '/app': AppBuilder,
  '/ml': MLBuilder,
  '/projects': Projects,
  '/flow': FlowEditor,
  '/sketch': Sketch,
  '/code': CodeEditor,
  '/preview': Preview,
  '/export': ExportPage,
  '/settings': SettingsPage,
  '/feedback': Feedback,
  '/about': About,
};
const NEEDS_PROJECT = new Set(['/flow', '/code', '/preview', '/export']);

function Loading() {
  return <LoadingScreen />;
}

function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="mt-1 text-sm text-neutral-500">The address does not match any page.</p>
      <button className="mt-4 text-sm font-medium text-accent-600 underline" onClick={() => navigate('/')}>Go to dashboard</button>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const ready = useApp((s) => s.ready);
  const init = useApp((s) => s.init);
  const current = useApp((s) => s.current);
  const consent = useApp((s) => s.settings.evolveConsent);
  const toast = useApp((s) => s.toast);

  useEffect(() => { void init(); }, [init]);
  useEffect(() => { if (ready) void initEvolve(consent === true); }, [ready, consent]);
  useEffect(() => {
    const off = onStorageModeChange((mode, reason) => {
      if (mode === 'memory') toast({ kind: 'warning', text: `Local storage is unavailable${reason ? ` (${reason})` : ''}. Work will be lost when you close the app — export your projects.` }, 0);
    });
    return () => { off(); };
  }, [toast]);
  useEffect(() => onAndroidBack(() => {
    const close = openModals[openModals.length - 1];
    if (close) { close(); return; }
    if (route.path !== '/') window.history.back();
    else void exitApp();
  }), [route.path]);
  // Scroll the content area to the top on navigation. `scrollTo` is missing in some embedded
  // webviews (and in tests), so it is called defensively.
  useEffect(() => {
    const main = document.getElementById('main');
    if (main && typeof main.scrollTo === 'function') main.scrollTo(0, 0);
    else if (main) main.scrollTop = 0;
  }, [route.path]);

  // Deep link to a project page without an open project → send the user to the project list.
  // This runs in an effect (never during render) and only once per target path, so it cannot
  // loop, fire twice in StrictMode, or re-render the app repeatedly.
  const needsProject = NEEDS_PROJECT.has(route.path);
  const blocked = ready && needsProject && !current;
  useEffect(() => {
    if (!blocked) return;
    const next = `/projects?next=${encodeURIComponent(route.path)}`;
    const t = setTimeout(() => navigateOnce(next), 0);
    return () => clearTimeout(t);
  }, [blocked, route.path]);

  if (!ready || blocked) return <Loading />;
  const Page = ROUTES[route.path] ?? NotFound;
  return (
    <Layout path={route.path}>
      <ErrorBoundary name="this page" resetKey={route.path}>
        <Suspense fallback={<Loading />}>
          <Page />
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}
