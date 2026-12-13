// When someone asks the Website builder for something that is really an app or game ("a number
// guessing game", "a pomodoro timer"), show the real, working app instead of a generic site — with
// a clear way to build a website anyway.
import { Gamepad2 } from 'lucide-react';
import type { BlueprintMatch } from '../../engine/blueprints';
import { AppPlan } from '../AppPlan';

export function AppGate({ match, text, onWebsite, compact }: { match: BlueprintMatch; text: string; onWebsite: () => void; compact?: boolean }) {
  const b = match.blueprint;
  return (
    <div className="anim-fade-up space-y-3">
      <div className="flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-3 text-[13px] dark:border-neutral-800 dark:bg-neutral-900">
        <Gamepad2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <p className="min-w-0 leading-relaxed">
          <span className="font-semibold">This is {b.kind === 'game' ? 'a game' : 'an app'}, not a website</span> — so here is the real, working {b.title}. Try it right here, change the options, then create it.
          <span className="text-neutral-500"> Wanted a website about it instead? Use the button below.</span>
        </p>
      </div>
      <AppPlan match={match} sourceText={text} onDecline={onWebsite} declineLabel="No — build a website instead" compact={compact} />
    </div>
  );
}
