// Loading feedback: a typing ticker with tool-related words, a branded loading screen, and an
// optional, relaxing mini-game ("Calm Bubbles") for long waits such as AI model downloads or Python start-up.
import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { BRAND } from '../config/branding';
import { cx } from '../lib/utils';

export const LOADING_WORDS = [
  'Sketching flowcharts', 'Connecting nodes', 'Planning pages', 'Wiring buttons', 'Checking decisions',
  'Laying out screens', 'Validating steps', 'Generating code', 'Packing files', 'Polishing the UI',
];

const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Types each word letter by letter, pauses, deletes it and moves on. */
export function TypingTicker({ words = LOADING_WORDS, className }: { words?: string[]; className?: string }) {
  const [text, setText] = useState('');
  const state = useRef({ word: 0, len: 0, deleting: false });
  useEffect(() => {
    if (reduceMotion()) { setText(words[0] ?? ''); return; }
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const s = state.current;
      const w = words[s.word % words.length] ?? '';
      if (!s.deleting) {
        s.len++;
        if (s.len >= w.length) { s.deleting = true; setText(w); timer = setTimeout(tick, 1100); return; }
      } else {
        s.len--;
        if (s.len <= 0) { s.deleting = false; s.word++; }
      }
      setText(w.slice(0, s.len));
      timer = setTimeout(tick, s.deleting ? 28 : 55);
    };
    timer = setTimeout(tick, 200);
    return () => clearTimeout(timer);
  }, [words]);
  return (
    <span className={cx('font-mono text-[13px]', className)} aria-hidden>
      {text}<span className="typing-dot ml-0.5">▍</span>
    </span>
  );
}

/** The loading animation: the supplied reveal video (public/brand/sketchflow-loader.mp4, muted,
 *  looped, centred via loading-video.json). Falls back to the static logo when the video is
 *  missing, fails to decode, or the user prefers reduced motion. */
export function LoadingMark({ size = 120, className }: { size?: number; className?: string }) {
  const v = BRAND.loadingVideo;
  const [failed, setFailed] = useState(false);
  const [still] = useState(reduceMotion);
  if (!v.available || failed || still) {
    return (
      <div className={cx('relative overflow-hidden rounded-[22%] bg-black', className)} style={{ width: size, height: size }} aria-hidden>
        <img src={BRAND.logo} alt="" className="absolute left-1/2 top-1/2 h-1/2 w-1/2 -translate-x-1/2 -translate-y-1/2 object-contain" />
      </div>
    );
  }
  return (
    <div className={cx('relative overflow-hidden rounded-[22%] bg-black', className)} style={{ width: size, height: size }} aria-hidden>
      <video
        src={v.src}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        onError={() => setFailed(true)}
        className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
        style={{ height: `${100 * v.zoom}%`, width: 'auto', transform: `translate(-${v.focusX}%, -${v.focusY}%)` }}
      />
    </div>
  );
}

/** Full-area loading state used while a page's code downloads. */
export function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="anim-fade-in flex h-full min-h-[240px] flex-col items-center justify-center gap-3 text-neutral-500">
      <LoadingMark size={BRAND.loadingVideo.available ? 140 : 112} />
      <TypingTicker />
    </div>
  );
}

const CALM_KEY = 'sf-calm-popped';
const CALM_LINES = ['Nice and easy.', 'No rush at all.', 'Breathe in… and out.', 'Lovely.', 'Take your time.', 'Almost there — enjoy the calm.'];
const HUES = ['#8ecbff', '#93dfb3', '#ffadc4', '#ffd27a', '#bba6ff', '#86dde8'];
type Bubble = { id: number; x: number; size: number; dur: number; hue: string; popped?: boolean };

/** Calm Bubbles: soft bubbles drift up slowly — tap them if you like. No timer, no score to beat,
 *  nothing to lose; bubbles that float away simply drift off. Total pops are kept on this device. */
export function CalmBubbles({ onClose }: { onClose?: () => void }) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [total, setTotal] = useState(() => { try { return Number(localStorage.getItem(CALM_KEY) || 0); } catch { return 0; } });
  const [line, setLine] = useState('Tap a bubble whenever you like.');
  const seq = useRef(0);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const [still] = useState(reduceMotion);

  useEffect(() => {
    const all = timers.current;
    const later = (fn: () => void, ms: number) => { const t = setTimeout(() => { all.delete(t); fn(); }, ms); all.add(t); };
    const spawn = () => {
      const id = ++seq.current;
      const b: Bubble = { id, x: 8 + Math.random() * 84, size: 34 + Math.round(Math.random() * 26), dur: 7 + Math.random() * 5, hue: HUES[id % HUES.length] };
      setBubbles((bs) => (bs.length >= 7 ? bs : [...bs, b]));
      later(() => setBubbles((cur) => cur.filter((c) => c.id !== id)), (still ? 9 : b.dur) * 1000);
    };
    spawn();
    const t = setInterval(spawn, 1300);
    return () => { clearInterval(t); all.forEach(clearTimeout); all.clear(); };
  }, [still]);

  const pop = (id: number) => {
    setBubbles((bs) => bs.map((b) => (b.id === id ? { ...b, popped: true } : b)));
    const t = setTimeout(() => { timers.current.delete(t); setBubbles((bs) => bs.filter((b) => b.id !== id)); }, 320);
    timers.current.add(t);
    const next = total + 1;
    setTotal(next);
    try { localStorage.setItem(CALM_KEY, String(next)); } catch { /* storage unavailable */ }
    if (next % 10 === 0) setLine(CALM_LINES[(next / 10) % CALM_LINES.length]);
    try { navigator.vibrate?.(8); } catch { /* not supported */ }
  };

  return (
    <div className="anim-fade-up rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
      <div className="mb-2 flex items-center gap-2 text-[13px]">
        <Sparkles className="h-4 w-4" />
        <span className="font-semibold">Calm Bubbles</span>
        <span className="text-neutral-500">· {total} popped</span>
        {onClose && <button onClick={onClose} className="ml-auto rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800" aria-label="Close game"><X className="h-3.5 w-3.5" /></button>}
      </div>
      <div className="relative h-[220px] select-none overflow-hidden rounded-lg bg-gradient-to-b from-sky-50 to-white dark:from-neutral-900 dark:to-neutral-950" style={{ touchAction: 'manipulation' }}>
        {bubbles.map((b) => (
          <div
            key={b.id}
            className={cx('absolute', !still && 'sf-float')}
            style={{ left: `${b.x}%`, bottom: still ? `${20 + (b.id * 37) % 60}%` : -b.size, animationDuration: `${b.dur}s`, marginLeft: -b.size / 2 }}
          >
            <button
              type="button"
              onPointerDown={() => { if (!b.popped) pop(b.id); }}
              aria-label="Bubble"
              className={cx('block rounded-full border-2 shadow-[0_6px_16px_-6px_rgba(0,0,0,.25),inset_4px_4px_10px_rgba(255,255,255,.8)]', b.popped ? 'sf-pop' : 'sf-sway')}
              style={{ width: b.size, height: b.size, borderColor: `${b.hue}`, background: `radial-gradient(circle at 32% 30%, #fff 0 12%, ${b.hue}aa 45%, ${b.hue} 100%)`, animationDelay: b.popped ? undefined : `${-(b.id % 5) * 0.4}s` }}
            />
          </div>
        ))}
        <p className="sf-shimmer pointer-events-none absolute inset-x-0 bottom-2 text-center text-[12px] text-neutral-500" aria-live="polite">{line}</p>
      </div>
    </div>
  );
}

/** Ticker + an opt-in game button, for long waits. */
export function WaitCompanion({ className }: { className?: string }) {
  const [play, setPlay] = useState(false);
  return (
    <div className={cx('space-y-2', className)}>
      <div className="flex items-center gap-2 text-neutral-500">
        <TypingTicker />
        {!play && <button onClick={() => setPlay(true)} className="ml-auto inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2 py-0.5 text-[12px] hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"><Sparkles className="h-3.5 w-3.5" />Relax while you wait</button>}
      </div>
      {play && <CalmBubbles onClose={() => setPlay(false)} />}
    </div>
  );
}
