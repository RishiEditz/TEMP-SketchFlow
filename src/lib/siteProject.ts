// Creates a Website & App Builder project from a plan (used by the builder start screen, the
// Assistant and New Project) and opens it as a flowchart.
import type { SitePlan } from '../engine/site/model';
import type { StackId } from '../engine/stacks';
import { analyse } from '../engine/requirements';
import { hasLayout, layoutPlan } from '../engine/site/graph';
import { siteToWorkflow } from '../engine/site/siteFlow';
import { htmlSiteFiles } from '../engine/site/genHtml';
import { useApp } from '../store/app';
import { track } from '../evolve/stats';
import { navigate } from './router';

export async function createSiteProject(p: SitePlan, sourceIdea: string, opts: { open?: boolean } = {}): Promise<void> {
  const a = analyse(sourceIdea);
  const stack: StackId = a.preferred === 'react-ts' ? 'react-ts' : a.preferred === 'react' ? 'react' : 'html';
  const plan = hasLayout(p) ? p : layoutPlan(p);
  const { createProject, updateProject } = useApp.getState();
  const summary = sourceIdea.slice(0, 2000);
  // The plan, its flowchart and an initial build are written before the record is saved, so the
  // project is immediately previewable and a refresh cannot leave a plan-less project behind.
  let build: Record<string, string> | null = null;
  try { build = htmlSiteFiles(plan); } catch { build = null; }
  await createProject({
    name: plan.name, description: summary, stack,
    requirements: { appType: 'static-site', features: [], entities: [], summary },
    site: { ...plan, idea: plan.idea ?? sourceIdea.slice(0, 8000) },
  });
  updateProject({
    workflow: siteToWorkflow(plan),
    ...(build ? { files: build, generatedAt: Date.now(), filesEdited: false } : {}),
  });
  await useApp.getState().saveNow();
  track('feature', `site.start.${plan.kind}`);
  if (opts.open !== false) navigate('/site', true);
}
