import { Cpu, Lock, Scale, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '../components/ui';
import { BRAND } from '../config/branding';
import { platformLabel, openExternal } from '../platform';

const LIBS: Array<[string, string, string]> = [
  ['React', 'MIT', 'https://react.dev'],
  ['React Flow (@xyflow/react)', 'MIT', 'https://reactflow.dev'],
  ['CodeMirror', 'MIT', 'https://codemirror.net'],
  ['WebLLM (MLC)', 'Apache-2.0', 'https://github.com/mlc-ai/web-llm'],
  ['Tesseract.js', 'Apache-2.0', 'https://tesseract.projectnaptha.com'],
  ['Pyodide', 'MPL-2.0', 'https://pyodide.org'],
  ['Sucrase', 'MIT', 'https://github.com/alangpierce/sucrase'],
  ['JSZip', 'MIT / GPLv3', 'https://stuk.github.io/jszip'],
  ['Zustand', 'MIT', 'https://github.com/pmndrs/zustand'],
  ['Lucide icons', 'ISC', 'https://lucide.dev'],
  ['Tailwind CSS', 'MIT', 'https://tailwindcss.com'],
  ['Capacitor', 'MIT', 'https://capacitorjs.com'],
  ['Electron', 'MIT', 'https://www.electronjs.org'],
];

export default function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title={`About ${BRAND.name}`} subtitle={`Version ${BRAND.version} · ${platformLabel()}`} />
      <Card className="p-4 text-[14px] leading-relaxed text-neutral-700 dark:text-neutral-300">
        <p>{BRAND.name} helps you turn an idea into a working software project: describe it, plan it with the guide, design the logic as a flowchart (or scan a hand-drawn one) or plan a website page by page, generate source code for HTML/CSS/JavaScript, TypeScript, React, Python, Flask or Django, test it, and download it as a ZIP.</p>
      </Card>
      <Card>
        <CardHeader title="Privacy" icon={<Lock className="h-4 w-4" />} />
        <ul className="list-disc space-y-1.5 p-4 pl-8 text-[13px] text-neutral-700 dark:text-neutral-300">
          <li>There is no account and no server-side storage. Projects, flowcharts, code and conversations are stored only on this device.</li>
          <li>AI models run locally in your browser/app using WebGPU. Your prompts and code are not sent to any AI service.</li>
          <li>Network requests happen only for: downloading AI models (Hugging Face / GitHub), recognition engines for Sketch2Code and the Python runtime (jsDelivr) — and only when you use those features — and feedback you choose to send (Web3Forms).</li>
          <li>Sketch2Code processes images on your device. Images are never uploaded.</li>
          <li>GENESIS EVOLVE usage statistics are off unless you opt in, contain only anonymous counters, are stored locally, and are sent only when you review and send a report. You can withdraw consent at any time.</li>
          <li>Feedback messages contain only what you type in the form (plus device details if you tick the box).</li>
        </ul>
      </Card>
      <Card>
        <CardHeader title="Limitations — please read" icon={<TriangleAlert className="h-4 w-4" />} />
        <ul className="list-disc space-y-1.5 p-4 pl-8 text-[13px] text-neutral-700 dark:text-neutral-300">
          <li>Generated code is a solid starting point, not a guaranteed finished product. Review and test it before using it for anything important.</li>
          <li>Small local AI models make mistakes. Requirements and technology recommendations come from a predictable rule-based analyser; AI output is labelled.</li>
          <li>Sketch recognition is approximate and works best with clear, dark lines and printed-style handwriting. Always check the correction view.</li>
          <li>Flask and Django apps need a Python server; they cannot run in the in-app preview or on GitHub Pages.</li>
          <li>Generated apps store data in the browser (web stacks) or in local files/SQLite (Python/Node). Multi-user or cloud storage requires a service such as Supabase (see Integrations).</li>
          <li>Local AI needs WebGPU and enough memory; 4 GB devices should use Quick AI.</li>
        </ul>
      </Card>
      <Card>
        <CardHeader title="Security" icon={<ShieldCheck className="h-4 w-4" />} />
        <p className="p-4 text-[13px] text-neutral-700 dark:text-neutral-300">Generated programs run in isolated sandboxes: web previews in a sandboxed frame without access to this app, console programs in separate workers with time limits. Imported files are validated. The desktop app uses context isolation with no Node.js access in the interface.</p>
      </Card>
      <Card>
        <CardHeader title="Open-source components" icon={<Scale className="h-4 w-4" />} />
        <ul className="grid gap-1 p-4 text-[13px] sm:grid-cols-2">
          {LIBS.map(([name, lic, url]) => (
            <li key={name}><button className="text-accent-600 hover:underline dark:text-accent-400" onClick={() => openExternal(url)}>{name}</button> <span className="text-neutral-500">· {lic}</span></li>
          ))}
        </ul>
        <p className="flex items-center gap-1.5 px-4 pb-4 text-[12px] text-neutral-500"><Cpu className="h-3.5 w-3.5" />AI models are provided by their authors under their own licences (Qwen: Apache-2.0; Llama 3.2: Llama Community Licence; SmolLM2: Apache-2.0).</p>
      </Card>
    </div>
  );
}
