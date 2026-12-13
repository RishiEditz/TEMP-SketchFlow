import { describe, expect, it } from 'vitest';
import { stripCode, systemPrompt } from '../src/ai/assistant';
import { analyse } from '../src/engine/requirements';
import { titleFor } from '../src/lib/chats';
import type { ChatMessage } from '../src/lib/types';

describe('assistant guide role', () => {
  it('removes fenced code from model replies', () => {
    const out = stripCode('Here is the plan.\n```python\nprint("hi")\n```\nThen make a flowchart.');
    expect(out).not.toContain('print(');
    expect(out).toContain('Here is the plan.');
    expect(out).toContain('Then make a flowchart.');
    expect(out).toMatch(/Code left out/);
  });

  it('removes unfenced runs of code lines but keeps numbered steps', () => {
    const reply = '1. Ask for the price\n2. Ask for the quantity\n3. Show the total\n\nfunction total(a, b) {\n  const t = a * b;\n  return t;\n}';
    const out = stripCode(reply);
    expect(out).toContain('1. Ask for the price');
    expect(out).toContain('3. Show the total');
    expect(out).not.toContain('function total');
  });

  it('collapses repeated notes and handles unterminated fences', () => {
    const out = stripCode('A\n```js\nx()\n```\n```js\ny()\n```\nB\n```html\n<div>');
    expect(out.match(/Code left out/g)).toHaveLength(2);
    expect(out).not.toContain('<div>');
  });

  it('tells the model never to write code and to point to flowcharts / page planning', () => {
    const p = systemPrompt(analyse('a website for my bakery'));
    expect(p).toMatch(/never write code/i);
    expect(p).toMatch(/Make a flowchart/);
    expect(p).toMatch(/press “Build it as a flowchart” to open the builder/);
    expect(systemPrompt(analyse('a python script that renames files'))).not.toMatch(/press “Build it as a flowchart”/);
    expect(p).toMatch(/How SketchFlow works/);
  });

  it('titles chats from the first user message', () => {
    const m = (role: 'user' | 'assistant', content: string): ChatMessage => ({ id: content, role, content, at: 0 });
    expect(titleFor([])).toBe('New chat');
    expect(titleFor([m('assistant', 'hi'), m('user', 'A website   for my bakery')])).toBe('A website for my bakery');
    expect(titleFor([m('user', 'x'.repeat(100))]).length).toBeLessThanOrEqual(60);
  });
});

describe('chat steps → flowchart', () => {
  it('splits comma-separated actions into separate steps', async () => {
    const { planFlow } = await import('../src/engine/flowPlan');
    const p = planFlow('Ask for the price and quantity, calculate total = price * quantity, then show the total');
    expect(p.kind).toBe('steps');
    if (p.kind !== 'steps') return;
    const kinds = p.result.workflow.nodes.map((n) => n.kind);
    expect(kinds).toContain('process');
    expect(kinds.filter((k) => k === 'output').length).toBe(1);
  });
});

describe('app guide', () => {
  it('recognises app questions but not ideas to build', async () => {
    const { matchHelp } = await import('../src/ai/guide');
    const id = (t: string) => matchHelp(t)?.id;
    expect(id('Show me around the app')).toBe('tour');
    expect(id("I'm new, where do I start?")).toBe('tour');
    expect(id('How do I make a flowchart easily?')).toBe('flowchart');
    expect(id('Check my flowchart for problems')).toBe('fix');
    expect(id('My flowchart has an unreachable node, how do I fix it?')).toBe('fix');
    expect(id('How do I make my website interactive?')).toBe('website');
    expect(id('How can I add buttons to my site?')).toBe('website');
    expect(id('How do I download my project?')).toBe('export');
    expect(id('How do I test my program?')).toBe('preview');
    expect(id('Which AI model should I use?')).toBe('ai');
    expect(id('How does Sketch2Code work with a photo?')).toBe('sketch');
    // Ideas and code questions are not help topics.
    expect(id('A website for my bakery with a menu, gallery and contact form.')).toBeUndefined();
    expect(id('An app to track my monthly expenses and income.')).toBeUndefined();
    expect(id('A program that asks for exam marks, calculates the average and says pass or fail.')).toBeUndefined();
    expect(id('Explain what this file does and point out possible problems.')).toBeUndefined();
  });

  it('lists the real problems of the open flowchart with fixes', async () => {
    const { flowIssuesHelp } = await import('../src/ai/guide');
    const out = flowIssuesHelp({ version: 1, nodes: [{ id: 'a', kind: 'start', label: 'Start', x: 0, y: 0 }, { id: 'b', kind: 'decision', label: 'age >= 18', x: 0, y: 0 }], edges: [{ id: 'e', source: 'a', target: 'b' }] }, 'Voting');
    expect(out).toContain('**Voting**');
    expect(out).toMatch(/Add at least one End node\. → Press \+/);
    expect(out).toMatch(/no outgoing connection/);
  });

  it('answers help without a model and keeps help out of the idea', async () => {
    const { rulesReply, userText, toModelMessages } = await import('../src/ai/assistant');
    const msgs: ChatMessage[] = [
      { id: '1', role: 'user', content: 'An app to track my monthly expenses.', at: 1 },
      { id: '2', role: 'assistant', content: 'ok', at: 2 },
      { id: '3', role: 'user', content: 'How do I preview and test it?', at: 3 },
    ];
    const r = rulesReply(msgs);
    expect(r.content).toMatch(/Preview & Testing/);
    expect(r.links?.[0].path).toBe('/preview');
    expect(userText(msgs)).toBe('An app to track my monthly expenses.');
    const sys = toModelMessages(msgs, analyse(userText(msgs)))[0].content as string;
    expect(sys).toMatch(/guide and tutor/);
    expect(sys).toMatch(/Reference answer/);
    const plain = toModelMessages(msgs.slice(0, 1), analyse(userText(msgs)))[0].content as string;
    expect(plain).toMatch(/How SketchFlow works/);
  });
});

describe('clarifying questions (no model needed)', () => {
  it('asks one question with one-tap answers when a request is too vague', async () => {
    const { nextQuestion } = await import('../src/ai/clarify');
    const app = nextQuestion('I want an app');
    expect(app?.question).toBe('What should the app do?');
    expect(app?.chips.length).toBeGreaterThanOrEqual(3);
    const site = nextQuestion('build something for my shop');
    expect(site?.question).toBe('What is the website for?');
  });

  it('moves on as answers arrive and then stops asking', async () => {
    const { nextQuestion } = await import('../src/ai/clarify');
    let said = 'I want an app';
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      const q = nextQuestion(said);
      if (!q) break;
      seen.push(q.question);
      said += `\n${q.chips[0]}`;
    }
    expect(new Set(seen).size).toBe(seen.length); // never asks the same thing twice
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.length).toBeLessThanOrEqual(4);
    expect(nextQuestion(said)).toBeNull();
  });

  it('does not interrupt a request that is already specific', async () => {
    const { nextQuestion } = await import('../src/ai/clarify');
    expect(nextQuestion('A website for my bakery called Sweet Crumbs with a menu, gallery and contact page for my customers')).toBeNull();
  });

  it('recognises a question that is already being answered', async () => {
    const { pendingAsk } = await import('../src/ai/clarify');
    const ask = { question: 'Who will use it?', chips: ['Just me'], source: 'I want an app' };
    const base = [{ id: 'a', role: 'assistant' as const, content: 'x', at: 1, ask }];
    expect(pendingAsk(base)?.question).toBe('Who will use it?');
    const answered = [...base, { id: 'b', role: 'user' as const, content: 'Just me', at: 2 }];
    expect(pendingAsk(answered)).toBeNull();
  });
});
