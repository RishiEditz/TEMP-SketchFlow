// Pick a design direction before the first build: four structurally different layouts, each
// previewed live from the ACTUAL plan (real generated HTML/CSS/JS in a sandboxed frame) — so the
// choice is between working sites, not colour swatches. The direction stays editable afterwards.
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { DirectionId } from '../../engine/site/directions';
import { DIRECTIONS, applyDirection, previewSrcDoc } from '../../engine/site/directions';
import type { SitePlan } from '../../engine/site/model';
import { Button } from '../ui';

export function DirectionPicker({
  plan,
  onPick,
  onCancel,
  intro = 'Pick a design direction — each one restructures the layout, type and depth of your site, not just the colours. You can switch or fine-tune it later.',
}: {
  plan: SitePlan;
  onPick: (plan: SitePlan) => void;
  onCancel?: () => void;
  intro?: string;
}) {
  const [chosen, setChosen] = useState<DirectionId>(plan.style.direction ?? 'minimal');
  // Previews are computed once per plan — four real builds of the same content.
  const docs = useMemo(
    () => Object.fromEntries(DIRECTIONS.map((d) => [d.id, previewSrcDoc(plan, d.id)])) as Record<DirectionId, string>,
    [plan],
  );

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-neutral-600 dark:text-neutral-300">{intro}</p>
      <div role="radiogroup" aria-label="Design direction" className="grid gap-3 sm:grid-cols-2">
        {DIRECTIONS.map((d) => {
          const active = chosen === d.id;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setChosen(d.id)}
              className={`group overflow-hidden rounded-xl border-2 text-left transition ${active ? 'border-neutral-900 dark:border-white' : 'border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600'}`}
            >
              <div className="relative">
                <iframe
                  title={`${d.name} preview`}
                  srcDoc={docs[d.id]}
                  sandbox="allow-scripts"
                  loading="lazy"
                  tabIndex={-1}
                  className="pointer-events-none block h-44 w-full border-0 bg-white"
                />
                {active && (
                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-white dark:bg-white dark:text-neutral-900">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                  </span>
                )}
              </div>
              <div className="border-t border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{d.name}</span>
                  <span className="text-[10px] uppercase tracking-wide text-neutral-500">{d.defaults.font === 'serif' ? 'Serif' : d.defaults.font === 'mono' ? 'Mono' : 'Sans'}</span>
                </div>
                <p className="mt-0.5 text-[12px] text-neutral-500">{d.blurb}</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {d.traits.map((t) => (
                    <span key={t} className="rounded-full border border-neutral-200 px-1.5 py-0.5 text-[10px] text-neutral-500 dark:border-neutral-700">{t}</span>
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => onPick({ ...plan, style: applyDirection(plan.style, chosen) })}>
          Build with {DIRECTIONS.find((d) => d.id === chosen)?.name}
        </Button>
        {onCancel && <Button variant="ghost" onClick={onCancel}>Back</Button>}
      </div>
    </div>
  );
}
