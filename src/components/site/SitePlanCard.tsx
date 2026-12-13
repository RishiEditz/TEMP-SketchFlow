// Shown in the Assistant and New Project when the idea is a website: what was understood, a live
// working preview of the generated site (updates while answering the follow-up), and one tap to
// open it as an editable flowchart in the Website & App Builder.
import { useDeferredValue, useMemo, useState } from 'react';
import { LayoutTemplate, MessageSquareText } from 'lucide-react';
import { planFromIdea } from '../../engine/site/suggest';
import { generateSite } from '../../engine/site/generate';
import { createSiteProject } from '../../lib/siteProject';
import { openSiteBuilder } from '../../lib/ideaHandoff';
import { errorMessage } from '../../lib/utils';
import { AppPreview } from '../AppPreview';
import { Button, Callout } from '../ui';
import { Understood } from './Understood';
import { appForIdea } from '../../engine/blueprints';
import { AppGate } from './AppGate';

export function SitePlanCard({ idea, compact }: { idea: string; compact?: boolean }) {
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = [idea.trim(), extra.trim()].filter(Boolean).join('\n\n');
  const deferred = useDeferredValue(full);
  const built = useMemo(() => {
    try {
      const plan = planFromIdea(deferred);
      return { plan, files: generateSite(plan, 'html').files, error: '' };
    } catch (e) {
      return { plan: null, files: {} as Record<string, string>, error: errorMessage(e) };
    }
  }, [deferred]);

  const [siteOnly, setSiteOnly] = useState(false);
  const appMatch = useMemo(() => (siteOnly ? null : appForIdea(idea)), [idea, siteOnly]);

  const create = async () => {
    if (!built.plan) return;
    setBusy(true); setError(null);
    try { await createSiteProject(planFromIdea(full), full); } catch (e) { setError(errorMessage(e)); setBusy(false); }
  };

  if (appMatch) return <AppGate match={appMatch} text={idea} onWebsite={() => setSiteOnly(true)} compact={compact} />;

  return (
    <div className="space-y-3">
      <Understood text={full} extra={extra} setExtra={setExtra} />
      {built.error
        ? <Callout tone="warning" title="Couldn't draft a preview">{built.error}</Callout>
        : <AppPreview files={built.files} title={`${built.plan?.name ?? 'Site'} preview`} label={`${built.plan?.name ?? 'Site'} — live preview`} className={compact ? 'h-[420px]' : 'h-[520px]'} />}
      {error && <Callout tone="error">{error}</Callout>}
      <div className="flex flex-wrap gap-1.5">
        <Button variant="primary" icon={<LayoutTemplate className="h-4 w-4" />} loading={busy} disabled={!built.plan} onClick={() => void create()}>Open as a flowchart & edit</Button>
        <Button variant="ghost" icon={<MessageSquareText className="h-4 w-4" />} onClick={() => openSiteBuilder(full)}>Plan page by page instead</Button>
      </div>
      <p className="text-[11px] text-neutral-500">Every page, button and section is editable in the builder — change text, add pages, connect buttons. Nothing is published until you download it.</p>
    </div>
  );
}
