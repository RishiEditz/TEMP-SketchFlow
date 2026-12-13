// Validation for the `ml` field of a project (storage and imports are untrusted).
import { ML_MODELS, ML_TASKS } from './runtime';
import type { MLTask } from './runtime';
import type { MLChoice } from './gen';

const TASKS = new Set<string>(ML_TASKS.map((t) => t.id));

export function coerceMLChoice(raw: unknown): MLChoice | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const task = (typeof r.task === 'string' && TASKS.has(r.task) ? r.task : undefined) as MLTask | undefined;
  if (!task) return undefined;
  const modelId = typeof r.modelId === 'string' && ML_MODELS.some((m) => m.id === r.modelId && m.task === task) ? r.modelId : (ML_MODELS.find((m) => m.task === task)?.id ?? '');
  if (!modelId) return undefined;
  const labels = Array.isArray(r.labels) ? r.labels.filter((l): l is string => typeof l === 'string').map((l) => l.slice(0, 40)).slice(0, 20) : undefined;
  const datasets: Record<string, string> = {};
  if (r.datasets && typeof r.datasets === 'object') {
    let total = 0;
    for (const [name, content] of Object.entries(r.datasets as Record<string, unknown>)) {
      if (typeof content !== 'string' || Object.keys(datasets).length >= 10) continue;
      total += content.length;
      if (total > 5 * 1024 * 1024) break;
      datasets[name.slice(0, 80)] = content;
    }
  }
  return {
    task,
    modelId,
    title: typeof r.title === 'string' ? r.title.slice(0, 80) : 'Machine learning app',
    idea: typeof r.idea === 'string' ? r.idea.slice(0, 2000) : undefined,
    ...(labels && labels.length ? { labels } : {}),
    ...(Object.keys(datasets).length ? { datasets } : {}),
  };
}
