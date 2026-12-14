// Decides how a free-text description becomes a flowchart:
//  • step-by-step logic   → parsed by FlowForge as written
//  • a short app idea     → a built-in recipe when one fits ("make a calculator")
//  • any other idea       → no flowchart (instead of a single "TODO" box holding the idea sentence)
import type { Workflow } from './ir';
import { parseCall, parseStatement } from './expr';
import { textToWorkflow } from './nlToFlow';
import type { NLFlowResult } from './nlToFlow';
import { matchRecipe } from './recipes';
import type { Recipe } from './recipes';
import { understand } from './understand';
import type { Understanding } from './understand';

export type FlowPlan =
  | { kind: 'steps'; result: NLFlowResult; droppedIdea: boolean }
  | { kind: 'recipe'; recipe: Recipe; result: NLFlowResult }
  | { kind: 'understood'; understanding: Understanding }
  | { kind: 'idea' };

/** The flowchart a plan produced, whatever kind it is (null when the plan drew nothing). */
export function flowOf(plan: FlowPlan): Workflow | null {
  if (plan.kind === 'steps' || plan.kind === 'recipe') return plan.result.workflow;
  if (plan.kind === 'understood') return plan.understanding.workflow;
  return null;
}

const APP_NOUN = /\b(?:program|programme|app|application|web\s*app|website|web\s*site|webpage|web\s+page|site|page|script|tool|game|calculator|converter|checker|generator|tracker|system|software|portal|dashboard|bot|platform|project|clone|ui|interface)s?\b/i;
const IDEA_START = /^(?:(?:please|pls|can\s+you|could\s+you|help\s+me)\s+)*(?:make|create|build|develop|design|write|code|generate|implement|program|give\s+me|i\s+(?:want|need|would\s+like)(?:\s+to\s+(?:make|create|build|develop|write))?|i'd\s+like(?:\s+to\s+(?:make|create|build))?|let'?s\s+(?:make|build|create))\b(?!\s+sure\b)/i;
const IDEA_DESCRIBE = /^(?:(?:a|an|my|the)\s+)?(?:simple\s+|basic\s+|small\s+|beginner\s+)?(?:[\w-]+\s+){0,4}(?:program|app|application|website|site|script|tool|game|calculator|converter|checker|generator|tracker|system)\b/i;
const CONTEXT_SENTENCE = /^(?:it|this|the\s+(?:app|program|website|site|page|tool|game))\s+(?:should|must|will|can|needs?\s+to|has\s+to|would)\b/i;

/** True for sentences that describe *what to build* rather than a step of logic. */
export function isIdeaSentence(sentence: string): boolean {
  const s = sentence.trim().replace(/[.!?]+$/, '');
  if (!s) return false;
  if (CONTEXT_SENTENCE.test(s)) return true;
  if (IDEA_START.test(s) && (APP_NOUN.test(s) || s.split(/\s+/).length <= 6)) return true;
  return IDEA_DESCRIBE.test(s) && APP_NOUN.test(s) && !/^(?:read|ask|print|display|show|set|if|while|for|repeat)\b/i.test(s);
}

/** Splits text into sentences while keeping line structure (one entry per sentence, with its line). */
function sentencesOf(text: string): string[] {
  return text.replace(/\r/g, '').split('\n').flatMap((l) => l.trim().split(/(?<=[.!?])\s+/)).map((s) => s.trim()).filter(Boolean);
}

/** True when a description is only an idea (no executable step anywhere). */
export function isIdeaOnly(text: string): boolean {
  const s = sentencesOf(text);
  return s.length > 0 && s.every(isIdeaSentence);
}

/** Removes leading idea sentences ("Make a calculator. It should …") so only real steps are parsed. */
export function stripIdeaSentences(text: string): { text: string; dropped: boolean } {
  const lines = text.replace(/\r/g, '').split('\n');
  let dropped = false;
  const out: string[] = [];
  for (const line of lines) {
    const indent = /^[\t ]*/.exec(line)![0];
    const body = line.trim();
    if (!body) { out.push(line); continue; }
    const kept = body.split(/(?<=[.!?])\s+/).filter((sent) => {
      // strip numbering like "1." before testing
      const plain = sent.replace(/^(?:step\s*)?\d+\s*[.):-]\s*/i, '');
      if (isIdeaSentence(plain)) { dropped = true; return false; }
      return true;
    });
    if (kept.length) out.push(indent + kept.join(' '));
  }
  return { text: out.join('\n').trim(), dropped };
}

/** Number of nodes that produce real code (not TODO comments). */
export function logicNodeCount(wf: Workflow): number {
  let n = 0;
  for (const node of wf.nodes) {
    switch (node.kind) {
      case 'input': case 'output': case 'decision': case 'condition': case 'loop': case 'validation':
        n++; break;
      case 'process': {
        const lines = (node.code || node.label).split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length && lines.every((l) => parseStatement(l))) n++;
        break;
      }
      case 'function': case 'subprocess':
        if (parseCall(node.code || node.label)) n++;
        break;
      default: break;
    }
  }
  return n;
}

/** True when a workflow has at least one real node (not just start/end). */
function hasLogic(wf: Workflow): boolean {
  return wf.nodes.some((n) => n.kind !== 'start' && n.kind !== 'end' && n.kind !== 'connector');
}

/** Plans the flowchart for a description. Never returns a flowchart made only of TODO boxes. */
export function planFlow(text: string): FlowPlan {
  const { text: rest, dropped } = stripIdeaSentences(text);
  const parsed = rest ? textToWorkflow(rest) : null;
  if (parsed && logicNodeCount(parsed.workflow) > 0) {
    // A short idea plus a stray step ("Make a BMI calculator. Show the result.") still prefers the recipe.
    // So does a one-line idea that the parser only half understood ("check whether a year is a leap year").
    const recipe = matchRecipe(text);
    const weak = parsed.warnings.length > 0 || !parsed.workflow.nodes.some((n) => n.kind === 'input');
    if (recipe && ((dropped && parsed.steps <= 2) || (parsed.steps <= 1 && weak))) return fromRecipe(recipe);
    // Requirement paragraphs parsed as a couple of stray steps are better served by the
    // understanding pipeline when it recognises substantially more structure (§2C/§5).
    const u = understand(text);
    if (u.features.length >= 3 && u.features.length > logicNodeCount(parsed.workflow) + 1 && u.confidence !== 'low') {
      return { kind: 'understood', understanding: u };
    }
    return { kind: 'steps', result: parsed, droppedIdea: dropped };
  }
  const recipe = matchRecipe(text);
  if (recipe) return fromRecipe(recipe);
  // Any other idea: understand it instead of giving up (universal creation, §4 — never reject
  // an idea because it is not in a catalogue).
  const u = understand(text);
  if (hasLogic(u.workflow) && u.features.length > 0) return { kind: 'understood', understanding: u };
  return { kind: 'idea' };
}

export interface TextHint { kind: 'ready' | 'needs-steps' | 'needs-detail' | 'empty'; message: string; example?: string }

/**
 * Explains what is missing from a description before drawing, so the user gets a specific next
 * step instead of a generic error. Used by the flowchart editor's "From text" panel.
 */
export function describeInput(text: string): TextHint {
  const t = text.trim();
  if (!t) return { kind: 'empty', message: 'Describe the process first — one step per line works best.' };
  const plan = planFlow(t);
  if (plan.kind === 'recipe') {
    return { kind: 'ready', message: `This matches the built-in “${plan.recipe.title}” recipe. Its steps will be filled in and stay editable.` };
  }
  if (plan.kind === 'understood') {
    const u = plan.understanding;
    return {
      kind: 'ready',
      message: `${u.workflow.nodes.length} nodes understood from your description (${u.confidence} confidence).${u.questions.length ? ` ${u.questions.length} open question${u.questions.length > 1 ? 's' : ''} will be listed after drawing.` : ''}`,
    };
  }
  if (plan.kind === 'steps') {
    const missing: string[] = [];
    if (!plan.result.workflow.nodes.some((n) => n.kind === 'input' || n.kind === 'output')) missing.push('no input or output step');
    if (missing.length) {
      return {
        kind: 'needs-detail',
        message: `Steps were recognised, but there is ${missing.join(' and ')} — the program would have nothing to show. Add lines like “Read the price” and “Display the result”.`,
        example: 'Read the price\nIf price > 100\n  Display "Expensive"\nOtherwise\n  Display "Cheap"',
      };
    }
    if (plan.result.warnings.length) return { kind: 'needs-detail', message: plan.result.warnings[0], example: 'Read age\nIf age >= 18\n  Display "Adult"\nOtherwise\n  Display "Minor"' };
    return { kind: 'ready', message: `${plan.result.steps} step${plan.result.steps > 1 ? 's' : ''} ready to draw.` };
  }
  // It reads like an idea, not steps: ask for the missing logic with a concrete example.
  const hasCondition = /\b(if|when|unless|otherwise|else|while|until|repeat|for each)\b/i.test(t);
  return {
    kind: 'needs-steps',
    message: hasCondition
      ? 'This reads like a description of the app rather than its steps. Write what happens first, then what is checked, then what is shown.'
      : 'This reads like an app idea. A flowchart needs the actual steps: what is read, calculated, decided and displayed.',
    example: 'Read the price\nIf price > 100\n  Display "Discount"\nOtherwise\n  Display "No discount"',
  };
}

function fromRecipe(recipe: Recipe): FlowPlan {
  return { kind: 'recipe', recipe, result: textToWorkflow(recipe.steps) };
}
