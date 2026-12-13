// Live, playable preview of a set of web files (index.html + css + js). Runs in the same sandboxed
// preview frame as Preview & Testing; rebuilds shortly after the files change.
import { useEffect, useRef, useState } from 'react';
import { Monitor, RotateCcw, Smartphone } from 'lucide-react';
import { buildWebPreview } from '../run/preview';
import { missingDependencies } from '../run/bundle';
import { errorMessage } from '../lib/utils';
import { Button, Spinner } from './ui';

export function AppPreview({ files, className, title = 'App preview', label = 'Live preview' }: { files: Record<string, string>; className?: string; title?: string; label?: string }) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const html = useRef('');
  const storage = useRef<Record<string, string>>({});
  const [nonce, setNonce] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(true);
  const [reset, setReset] = useState(0);
  // Packages the sandbox cannot install (anything beyond React) are reported instead of a blank frame.
  const deps = useRef(missingDependencies(files));
  deps.current = missingDependencies(files);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const r = await buildWebPreview(files, 'html', storage.current);
        if (cancelled) return;
        html.current = r.html;
        setError(null);
        setNonce((n) => n + 1);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e));
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [files, reset]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!iframe.current || e.source !== iframe.current.contentWindow) return;
      const d = e.data;
      if (!d || d.__fg !== 1) return;
      if (d.type === 'host-ready') iframe.current.contentWindow?.postMessage({ type: 'fg-render', html: html.current }, '*');
      else if (d.type === 'storage' && typeof d.key === 'string') {
        if (d.value === null) delete storage.current[d.key]; else storage.current[d.key] = String(d.value).slice(0, 200_000);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 ${className ?? ''}`}>
      <div className="flex shrink-0 items-center gap-1 border-b border-neutral-200 px-2 py-1.5 dark:border-neutral-800">
        <span className="relative mr-1 flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
        <span className="text-[12px] font-semibold">{label}</span>
        <span className="hidden text-[11px] text-neutral-500 sm:inline">· try it — it really works</span>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => { storage.current = {}; setReset((n) => n + 1); }} title="Restart and clear saved scores" aria-label="Restart preview" />
          <Button size="sm" variant={phone ? 'subtle' : 'ghost'} icon={<Smartphone className="h-4 w-4" />} onClick={() => setPhone(true)} aria-label="Phone width" />
          <Button size="sm" variant={!phone ? 'subtle' : 'ghost'} icon={<Monitor className="h-4 w-4" />} onClick={() => setPhone(false)} aria-label="Full width" />
        </div>
      </div>
      {deps.current.message && (
        <p className="border-b border-amber-200 bg-amber-50 p-2.5 text-[12px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{deps.current.message}</p>
      )}
      {error && <p className="p-3 text-sm text-red-600">Preview failed: {error}</p>}
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-neutral-100 p-2 dark:bg-neutral-950">
        {nonce === 0 && !error && <div className="flex items-center gap-2 p-6 text-sm text-neutral-500"><Spinner /> Building…</div>}
        {nonce > 0 && (
          <iframe
            key={nonce}
            ref={iframe}
            title={title}
            src="./preview.html"
            sandbox="allow-scripts allow-forms allow-modals"
            className="h-full min-h-[520px] rounded-md border border-neutral-200 bg-white dark:border-neutral-800"
            style={{ width: phone ? 390 : '100%', maxWidth: '100%' }}
          />
        )}
      </div>
    </div>
  );
}
