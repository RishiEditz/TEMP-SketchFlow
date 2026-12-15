// Creates an Application Mode project from a description (spec §7): understanding → plan +
// unified flowchart → an initial build, all written before the record is saved so the project is
// immediately previewable — same pattern as createSiteProject.
import { planApp } from '../engine/app/plan';
import { generateAppProject } from '../engine/app/generate';
import { useApp } from '../store/app';
import { track } from '../evolve/stats';
import { navigate } from './router';

export async function createAppProject(
  text: string,
  opts: { name?: string; open?: boolean } = {},
): Promise<{ plan: ReturnType<typeof planApp>['plan'] }> {
  const { plan, understanding } = planApp(text);
  const { createProject, updateProject } = useApp.getState();
  const name = (opts.name || plan.purpose || 'Untitled application').slice(0, 80);
  const summary = text.slice(0, 2000);

  await createProject({
    name,
    description: summary,
    stack: 'html',
    requirements: {
      appType: 'interactive-web',
      features: understanding.features.slice(0, 12),
      entities: plan.entities.map((e) => ({
        name: e.name,
        plural: `${e.name.toLowerCase()}s`,
        fields: e.fields.map((f) => ({
          name: f.name,
          label: f.label,
          type: f.type === 'checkbox' ? ('boolean' as const) : f.type === 'number' ? ('number' as const) : f.type === 'date' ? ('date' as const) : f.type === 'email' ? ('email' as const) : ('text' as const),
          required: f.required,
        })),
      })),
      summary: summary.slice(0, 500),
    },
    appPlan: plan,
  });
  updateProject({ workflow: understanding.workflow });

  // Initial build. A flowchart that cannot compile yet leaves the plan saved; the App Builder
  // shows the issues and the user fixes the flowchart, then generates (never a fake build).
  try {
    const build = generateAppProject({ plan, workflow: understanding.workflow, name });
    updateProject({ files: build.files, generatedAt: Date.now(), filesEdited: false });
  } catch {
    /* flowchart needs fixes first — plan and workflow are already saved */
  }

  await useApp.getState().saveNow();
  track('feature', 'app.start');
  if (opts.open !== false) navigate('/app', true);
  return { plan };
}
