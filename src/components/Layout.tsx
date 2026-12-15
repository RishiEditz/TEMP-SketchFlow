import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { PanelsTopLeft,
  Bot, Code2, Download, FolderOpen, Home, Info, LifeBuoy, Menu, Moon, MonitorPlay, PanelLeftClose, PanelLeftOpen,
  Plus, ScanLine, LayoutTemplate, Settings as SettingsIcon, Sun, Workflow, X, CheckCircle2, AlertCircle, Loader2, Circle, Brain,
} from 'lucide-react';
import { useApp } from '../store/app';
import { navigate } from '../lib/router';
import { cx } from '../lib/utils';
import { BRAND } from '../config/branding';
import { Button } from './ui';
import { ConfirmHost } from './ConfirmHost';
import { useAi } from '../ai/engine';
import { STACKS } from '../engine/stacks';

export interface NavItem { path: string; label: string; icon: ReactNode; needsProject?: boolean }

export const NAV: NavItem[] = [
  { path: '/', label: 'Dashboard', icon: <Home className="h-4 w-4" /> },
  { path: '/assistant', label: 'AI Assistant', icon: <Bot className="h-4 w-4" /> },
  { path: '/new', label: 'New Project', icon: <Plus className="h-4 w-4" /> },
  { path: '/site', label: 'Website Builder', icon: <LayoutTemplate className="h-4 w-4" /> },
  { path: '/app', label: 'Application Builder', icon: <PanelsTopLeft className="h-4 w-4" /> },
  { path: '/ml', label: 'Machine Learning', icon: <Brain className="h-4 w-4" /> },
  { path: '/projects', label: 'My Projects', icon: <FolderOpen className="h-4 w-4" /> },
  { path: '/flow', label: 'Flowchart Editor', icon: <Workflow className="h-4 w-4" />, needsProject: true },
  { path: '/sketch', label: 'Sketch2Code', icon: <ScanLine className="h-4 w-4" /> },
  { path: '/code', label: 'Code Editor', icon: <Code2 className="h-4 w-4" />, needsProject: true },
  { path: '/preview', label: 'Preview & Testing', icon: <MonitorPlay className="h-4 w-4" />, needsProject: true },
  { path: '/export', label: 'Project Export', icon: <Download className="h-4 w-4" />, needsProject: true },
];
export const NAV_SECONDARY: NavItem[] = [
  { path: '/settings', label: 'Settings', icon: <SettingsIcon className="h-4 w-4" /> },
  { path: '/feedback', label: 'Feedback & Support', icon: <LifeBuoy className="h-4 w-4" /> },
  { path: '/about', label: 'About & Privacy', icon: <Info className="h-4 w-4" /> },
];
const MOBILE_TABS = ['/', '/assistant', '/site', '/code'];
const SHORT_LABEL: Record<string, string> = { '/': 'Home', '/assistant': 'AI', '/site': 'Builder', '/code': 'Code' };

function useDark() {
  const theme = useApp((s) => s.settings.theme);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const on = () => setSystemDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#ffffff');
  }, [dark]);
  return dark;
}

function SaveIndicator() {
  const state = useApp((s) => s.saveState);
  const current = useApp((s) => s.current);
  const saveNow = useApp((s) => s.saveNow);
  if (!current) return null;
  const map = {
    saved: { icon: <CheckCircle2 className="h-3.5 w-3.5 text-neutral-900 dark:text-neutral-100" />, text: 'Saved' },
    saving: { icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />, text: 'Saving…' },
    unsaved: { icon: <Circle className="h-3 w-3 fill-amber-500 text-amber-500" />, text: 'Unsaved' },
    error: { icon: <AlertCircle className="h-3.5 w-3.5 text-red-600" />, text: 'Save failed — retry' },
  }[state];
  return (
    <button onClick={() => void saveNow()} title="Projects save automatically. Click to save now." className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800">
      {map.icon}<span className="hidden sm:inline">{map.text}</span>
    </button>
  );
}

function AiChip() {
  const { status, modelId, progress } = useAi();
  if (status === 'idle') return null;
  const label = status === 'loading' ? `Loading AI ${progress !== null ? Math.round(progress * 100) + '%' : ''}` : status === 'error' ? 'AI error' : 'AI ready';
  return (
    <button onClick={() => navigate('/assistant')} title={modelId ?? ''} className={cx('hidden items-center gap-1.5 rounded-md px-2 py-1 text-[12px] sm:inline-flex', status === 'error' ? 'text-red-600' : 'text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800')}>
      <Bot className="h-3.5 w-3.5" />{label}
    </button>
  );
}

function NavLink({ item, active, collapsed, onClick, disabled }: { item: NavItem; active: boolean; collapsed?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? item.label : disabled ? 'Open or create a project first' : undefined}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors',
        active ? 'bg-accent-50 text-accent-700 dark:bg-accent-700/20 dark:text-accent-300' : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100',
        disabled && 'opacity-50',
        collapsed && 'justify-center px-0',
      )}
    >
      {item.icon}
      {!collapsed && <span className="truncate">{item.label}</span>}
    </button>
  );
}

export function Layout({ path, children }: { path: string; children: ReactNode }) {
  const dark = useDark();
  const collapsed = useApp((s) => s.settings.sidebarCollapsed);
  const setSettings = useApp((s) => s.setSettings);
  const theme = useApp((s) => s.settings.theme);
  const current = useApp((s) => s.current);
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  const [moreOpen, setMoreOpen] = useState(false);
  const isActive = (p: string) => (p === '/' ? path === '/' : path === p || path.startsWith(p + '/'));
  const go = (item: NavItem) => {
    setMoreOpen(false);
    if (item.needsProject && !current) { navigate(`/projects?next=${encodeURIComponent(item.path)}`); return; }
    navigate(item.path);
  };
  const cycleTheme = () => setSettings({ theme: theme === 'system' ? (dark ? 'light' : 'dark') : theme === 'dark' ? 'light' : 'dark' });
  // Website projects show the builder (a normal scrolling page) under /flow.
  const fullBleed = ['/code', '/preview'].includes(path) || (path === '/flow' && !current?.site);

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Desktop sidebar */}
      <aside className={cx('hidden shrink-0 flex-col border-r border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900 md:flex', collapsed ? 'w-14' : 'w-56')}>
        <div className={cx('flex h-12 items-center gap-2 border-b border-neutral-100 px-3 dark:border-neutral-800', collapsed && 'justify-center px-0')}>
          <img src={BRAND.logo} alt="" className="h-7 w-7 rounded-md" />
          {!collapsed && <span className="truncate text-[15px] font-semibold tracking-tight">{BRAND.name}</span>}
        </div>
        <nav aria-label="Main" className="thin-scroll flex-1 space-y-0.5 overflow-y-auto p-2">
          {NAV.map((it) => <NavLink key={it.path} item={it} active={isActive(it.path)} collapsed={collapsed} disabled={it.needsProject && !current} onClick={() => go(it)} />)}
          <div className="my-2 border-t border-neutral-100 dark:border-neutral-800" />
          {NAV_SECONDARY.map((it) => <NavLink key={it.path} item={it} active={isActive(it.path)} collapsed={collapsed} onClick={() => go(it)} />)}
        </nav>
        <div className={cx('flex border-t border-neutral-100 p-2 dark:border-neutral-800', collapsed ? 'flex-col items-center gap-1' : 'items-center justify-between')}>
          <Button variant="ghost" size="icon" onClick={cycleTheme} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Button>
          <Button variant="ghost" size="icon" onClick={() => setSettings({ sidebarCollapsed: !collapsed })} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}</Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="pt-safe shrink-0 border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex h-12 items-center gap-2 px-3">
            <img src={BRAND.logo} alt="" className="h-7 w-7 rounded-md md:hidden" />
            <span className="text-[15px] font-semibold md:hidden">{BRAND.name}</span>
            {current ? (
              <button onClick={() => navigate('/projects')} className="ml-1 hidden min-w-0 items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800 sm:flex" title="Switch project">
                <span className="truncate font-medium">{current.name}</span>
                <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">{STACKS[current.stack].short}</span>
              </button>
            ) : (
              <span className="ml-1 hidden text-[13px] text-neutral-500 sm:inline">No project open</span>
            )}
            <div className="ml-auto flex items-center gap-1">
              <AiChip />
              <SaveIndicator />
              <Button variant="ghost" size="icon" className="md:hidden" onClick={cycleTheme} aria-label="Toggle theme">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Button>
            </div>
          </div>
          {current && (
            <button onClick={() => navigate('/projects')} className="flex w-full items-center gap-2 border-t border-neutral-100 px-3 py-1.5 text-left text-[12px] dark:border-neutral-800 sm:hidden">
              <span className="truncate font-medium">{current.name}</span>
              <span className="shrink-0 rounded bg-neutral-100 px-1.5 text-[11px] text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">{STACKS[current.stack].short}</span>
            </button>
          )}
        </header>

        <main id="main" className={cx('min-h-0 flex-1', fullBleed ? 'overflow-hidden' : 'thin-scroll overflow-y-auto')}>
          {fullBleed ? <div key={path} className="anim-fade-in h-full">{children}</div> : <div key={path} className="anim-fade-up mx-auto w-full max-w-6xl px-3 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8">{children}</div>}
        </main>

        {/* Mobile bottom navigation */}
        <nav aria-label="Main" className="pb-safe shrink-0 border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900 md:hidden">
          <div className="grid grid-cols-5">
            {MOBILE_TABS.map((p) => {
              const it = NAV.find((n) => n.path === p)!;
              return (
                <button key={p} onClick={() => go(it)} aria-current={isActive(p) ? 'page' : undefined} className={cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive(p) ? 'text-accent-600 dark:text-accent-400' : 'text-neutral-500')}>
                  {it.icon}<span>{SHORT_LABEL[p] ?? it.label.split(' ')[0]}</span>
                </button>
              );
            })}
            <button onClick={() => setMoreOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-neutral-500" aria-haspopup="dialog">
              <Menu className="h-4 w-4" /><span>More</span>
            </button>
          </div>
        </nav>
      </div>

      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setMoreOpen(false)}>
          <div role="dialog" aria-label="More pages" className="pb-safe absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl bg-white p-3 dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-sm font-semibold">All pages</span>
              <Button variant="ghost" size="icon" onClick={() => setMoreOpen(false)} aria-label="Close"><X className="h-4 w-4" /></Button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {[...NAV, ...NAV_SECONDARY].map((it) => <NavLink key={it.path} item={it} active={isActive(it.path)} disabled={it.needsProject && !current} onClick={() => go(it)} />)}
            </div>
          </div>
        </div>
      )}

      <ConfirmHost />

      {/* Toasts */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-3 md:bottom-4 md:items-end md:pr-4">
        {toasts.map((t) => (
          <div key={t.id} className={cx('anim-toast pointer-events-auto flex max-w-md items-start gap-2 rounded-lg border px-3 py-2 text-[13px] shadow-lg', t.kind === 'error' ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100' : t.kind === 'success' ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-white dark:text-neutral-900' : t.kind === 'warning' ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100' : 'border-neutral-200 bg-white text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100')}>
            <span className="flex-1">{t.text}</span>
            {t.action && <button className="font-semibold underline" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
