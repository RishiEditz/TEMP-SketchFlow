// Turns an assistant chat into a flowchart project (the assistant plans; it never writes code).
import { flowOf, planFlow } from '../engine/flowPlan';
import type { FlowPlan } from '../engine/flowPlan';
import { analyse, buildRequirements } from '../engine/requirements';
import { hasMeaningfulWorkflow } from '../engine/codegen';
import { chatComplete, isModelReady } from '../ai/engine';
import { extractSteps, stepsPrompt, userText } from '../ai/assistant';
import { useApp } from '../store/app';
import type { ChatMessage } from './types';
import type { StackId } from '../engine/stacks';

export type ChatFlowResult = { ok: true; note: string } | { ok: false; message: string };

const looksLikeSteps = (t: string) => t.split('\n').filter((l) => /^\s*(\d+[.)]|[-*•])\s+\S/.test(l)).length >= 3;

/** Finds the best flowchart for a chat: the user's own steps, a numbered plan the assistant wrote,
 * a built-in recipe, or (when a model is loaded) an outline written by the model. */
export async function planFromChat(messages: ChatMessage[], onStatus?: (s: string) => void): Promise<{ plan: FlowPlan; source: string }> {
  const users = userText(messages);
  let plan = planFlow(users);
  if (plan.kind !== 'idea') return { plan, source: plan.kind === 'recipe' ? `the built-in “${plan.recipe.title}” flowchart` : plan.kind === 'understood' ? 'your description, understood' : 'the steps you described' };
  const lastPlan = [...messages].reverse().find((m) => m.role === 'assistant' && !m.error && looksLikeSteps(m.content));
  if (lastPlan) {
    plan = planFlow(lastPlan.content.replace(/\*\*/g, ''));
    if (plan.kind !== 'idea') return { plan, source: 'the steps in the assistant’s plan' };
  }
  if (isModelReady()) {
    onStatus?.('Asking the AI model to outline the steps…');
    const context = [users, lastPlan?.content ?? ''].join('\n').slice(0, 2000);
    const steps = extractSteps(await chatComplete(stepsPrompt(context), { temperature: 0.2, maxTokens: 400 }));
    if (steps.split('\n').length >= 3) {
      plan = planFlow(steps);
      if (plan.kind !== 'idea') return { plan, source: 'an outline written by the AI model — check it' };
    }
  }
  return { plan, source: '' };
}

export async function createFlowFromChat(messages: ChatMessage[], onStatus?: (s: string) => void): Promise<ChatFlowResult> {
  const { plan, source } = await planFromChat(messages, onStatus);
  const drawn = flowOf(plan);
  if (!drawn || !hasMeaningfulWorkflow(drawn)) {
    return { ok: false, message: 'There are no steps to draw yet. Describe what happens in order — for example “ask for the price and quantity, calculate the total, show it” — or ask the assistant to “list the steps”.' };
  }
  const text = userText(messages);
  const a = analyse(text);
  const stack: StackId = a.preferred && ['python', 'javascript', 'typescript'].includes(a.preferred) ? a.preferred : 'python';
  const first = text.split('\n')[0].replace(/\s+/g, ' ').trim();
  const short = first.length > 40 ? `${first.slice(0, 40).replace(/\s+\S*$/, '')}…` : first;
  const title = (a.domain ? a.title : short ? `Flowchart: ${short}` : 'Chat flowchart').slice(0, 80);
  const { createProject, updateProject } = useApp.getState();
  await createProject({ name: title, description: text.slice(0, 500), stack, requirements: buildRequirements(analyse(text), { features: [], stack, title, summary: text.slice(0, 500) }) });
  updateProject({ workflow: drawn });
  return { ok: true, note: `Flowchart made from ${source}.` };
}
