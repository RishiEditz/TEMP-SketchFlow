// Engine contract (spec §8): every project category maps to an engine with an honest status, a
// workspace route and the editable representations it supports. Code generation and workspace
// selection both dispatch through this registry, so adding a future category means adding one
// entry — not rewriting the platform. The unified flowchart remains central: every engine keeps
// a Workflow in the project record and most expose it as their source of truth.
import type { EngineId, RepresentationId } from './classify';
import type { Project } from '../lib/types';
import type { GenerateResult } from './codegen';
import { generateProject } from './codegen';
import { generateApp } from './blueprints';
import { generateMLProject } from './ml/gen';
import { generateSite } from './site/generate';
import { generateAppProject } from './app/generate';

export interface EngineDef {
  id: EngineId;
  label: string;
  /** Workspace route where this engine's editable representation opens. */
  route: string;
  blurb: string;
  /** Editable representations this engine offers (the flowchart is available on every engine). */
  representations: RepresentationId[];
  /** Honest status in this build — never claim a planned engine as working. */
  status: 'implemented' | 'partial' | 'planned';
}

export const ENGINES: EngineDef[] = [
  {
    id: 'app',
    label: 'Application builder',
    route: '/app',
    blurb: 'Description → purpose, screens, data and navigation → a real multi-screen app.',
    representations: ['screen-flow', 'flowchart'],
    status: 'implemented',
  },
  {
    id: 'blueprint',
    label: 'Built-in apps',
    route: '/code',
    blurb: 'Pre-built working apps and games (snake, timer, flashcards…) with editable options.',
    representations: ['flowchart'],
    status: 'implemented',
  },
  {
    id: 'ml',
    label: 'Machine learning builder',
    route: '/ml',
    blurb: 'Digit recognition, classification, chatbots and prediction with local models.',
    representations: ['pipeline', 'flowchart'],
    status: 'implemented',
  },
  {
    id: 'site',
    label: 'Website builder',
    route: '/site',
    blurb: 'Description → pages, components, interactions and a chosen design direction → a working site.',
    representations: ['site-map', 'flowchart'],
    status: 'implemented',
  },
  {
    id: 'flow',
    label: 'Flowchart & code',
    route: '/flow',
    blurb: 'Any idea as a unified flowchart → real source in 8 stacks; the universal fallback.',
    representations: ['flowchart', 'pipeline', 'state-machine', 'data-model', 'storyboard', 'ui-map'],
    status: 'implemented',
  },
];

export function engineDef(id: EngineId): EngineDef {
  return ENGINES.find((e) => e.id === id) ?? ENGINES[ENGINES.length - 1];
}

/** Which engine owns a project record. Order matters and mirrors codegen dispatch. */
export function projectEngine(p: Pick<Project, 'site' | 'app' | 'ml' | 'appPlan'>): EngineId {
  if (p.appPlan) return 'app';
  if (p.app) return 'blueprint';
  if (p.ml) return 'ml';
  if (p.site) return 'site';
  return 'flow';
}

/** Workspace route for a project record (opens the engine's editable representation). */
export function engineRoute(p: Pick<Project, 'site' | 'ml' | 'appPlan'> & Partial<Pick<Project, 'app'>> | null | undefined): string {
  if (!p) return '/code';
  return engineDef(projectEngine(p)).route;
}

/** Code generation dispatch — one place, ordered by projectEngine(); every engine's real generator. */
export function generateFiles(current: Project): GenerateResult {
  switch (projectEngine(current)) {
    case 'app': {
      const r = generateAppProject({ plan: current.appPlan!, workflow: current.workflow, name: current.name });
      return { files: r.files, warnings: r.warnings, workflowIncluded: true };
    }
    case 'blueprint':
      return { ...generateApp(current.app!, current.stack, current.name), workflowIncluded: false };
    case 'ml':
      return { ...generateMLProject({ ...current.ml!, title: current.name }), workflowIncluded: false };
    case 'site':
      return { ...generateSite(current.site!, current.stack), workflowIncluded: false };
    default:
      return generateProject({ title: current.name, summary: current.description, requirements: { ...current.requirements, stack: current.stack, title: current.name }, workflow: current.workflow });
  }
}
