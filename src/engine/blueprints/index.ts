// Built-in apps ("blueprints"): complete, hand-written and tested games and tools that SketchFlow
// builds when a request names one ("make tic tac toe", "a quiz about space", "expense tracker").
// Each one ships a real web version (HTML/CSS/JS) and, where it makes sense, a terminal Python
// version, plus a "how it works" flowchart. Options (name, colour, difficulty…) are filled in
// when the files are generated; everything else is real working code, not a template stub.
import baseCss from './apps/_base/base.css?raw';
import baseJs from './apps/_base/base.js?raw';
import pageHtml from './apps/_base/page.html?raw';
import tttBody from './apps/tictactoe/body.html?raw';
import tttCss from './apps/tictactoe/style.css?raw';
import tttJs from './apps/tictactoe/app.js?raw';
import tttPy from './apps/tictactoe/main.py?raw';
import snakeBody from './apps/snake/body.html?raw';
import snakeCss from './apps/snake/style.css?raw';
import snakeJs from './apps/snake/app.js?raw';
import memoryBody from './apps/memory/body.html?raw';
import memoryCss from './apps/memory/style.css?raw';
import memoryJs from './apps/memory/app.js?raw';
import rpsBody from './apps/rps/body.html?raw';
import rpsCss from './apps/rps/style.css?raw';
import rpsJs from './apps/rps/app.js?raw';
import rpsPy from './apps/rps/main.py?raw';
import guessBody from './apps/guess/body.html?raw';
import guessCss from './apps/guess/style.css?raw';
import guessJs from './apps/guess/app.js?raw';
import guessPy from './apps/guess/main.py?raw';
import calcBody from './apps/calculator/body.html?raw';
import calcCss from './apps/calculator/style.css?raw';
import calcJs from './apps/calculator/app.js?raw';
import calcPy from './apps/calculator/main.py?raw';
import todoBody from './apps/todo/body.html?raw';
import todoCss from './apps/todo/style.css?raw';
import todoJs from './apps/todo/app.js?raw';
import todoPy from './apps/todo/main.py?raw';
import quizBody from './apps/quiz/body.html?raw';
import quizCss from './apps/quiz/style.css?raw';
import quizJs from './apps/quiz/app.js?raw';
import quizPy from './apps/quiz/main.py?raw';
import expBody from './apps/expenses/body.html?raw';
import expCss from './apps/expenses/style.css?raw';
import expJs from './apps/expenses/app.js?raw';
import timerBody from './apps/timer/body.html?raw';
import timerCss from './apps/timer/style.css?raw';
import timerJs from './apps/timer/app.js?raw';
import convBody from './apps/converter/body.html?raw';
import convCss from './apps/converter/style.css?raw';
import convJs from './apps/converter/app.js?raw';
import bmiBody from './apps/bmi/body.html?raw';
import bmiCss from './apps/bmi/style.css?raw';
import bmiJs from './apps/bmi/app.js?raw';
import bmiPy from './apps/bmi/main.py?raw';
import pwBody from './apps/password/body.html?raw';
import pwCss from './apps/password/style.css?raw';
import pwJs from './apps/password/app.js?raw';
import pwPy from './apps/password/main.py?raw';
import g2048Body from './apps/g2048/body.html?raw';
import g2048Css from './apps/g2048/style.css?raw';
import g2048Js from './apps/g2048/app.js?raw';
import hangBody from './apps/hangman/body.html?raw';
import hangCss from './apps/hangman/style.css?raw';
import hangJs from './apps/hangman/app.js?raw';
import typingBody from './apps/typing/body.html?raw';
import typingCss from './apps/typing/style.css?raw';
import typingJs from './apps/typing/app.js?raw';
import flashBody from './apps/flashcards/body.html?raw';
import flashCss from './apps/flashcards/style.css?raw';
import flashJs from './apps/flashcards/app.js?raw';
import habitsBody from './apps/habits/body.html?raw';
import habitsCss from './apps/habits/style.css?raw';
import habitsJs from './apps/habits/app.js?raw';
import notesBody from './apps/notes/body.html?raw';
import notesCss from './apps/notes/style.css?raw';
import notesJs from './apps/notes/app.js?raw';
import weatherBody from './apps/weather/body.html?raw';
import weatherCss from './apps/weather/style.css?raw';
import weatherJs from './apps/weather/app.js?raw';
import diceBody from './apps/dice/body.html?raw';
import diceCss from './apps/dice/style.css?raw';
import diceJs from './apps/dice/app.js?raw';
import tipBody from './apps/tip/body.html?raw';
import tipCss from './apps/tip/style.css?raw';
import tipJs from './apps/tip/app.js?raw';
import ageBody from './apps/age/body.html?raw';
import ageCss from './apps/age/style.css?raw';
import ageJs from './apps/age/app.js?raw';
import type { Workflow } from '../ir';
import type { Requirements } from '../requirements';
import type { StackId } from '../stacks';
import { FLOWS } from './flows';
import { planFlow } from '../flowPlan';
import { QUIZ_BANKS, quizBankFor } from './quizBank';

export type AppStack = Extract<StackId, 'html' | 'python'>;
export type OptionValue = string | number;

export interface AppOption {
  key: string;
  label: string;
  choices: Array<{ value: OptionValue; label: string }>;
  default: OptionValue;
}

export interface Blueprint {
  id: string;
  title: string;
  kind: 'game' | 'tool';
  emoji: string;
  /** One line shown under the title in the app and in SketchFlow. */
  summary: string;
  features: string[];
  /** A clear request for this app ("tic tac toe", "snake game"). */
  match: RegExp;
  /** Only counts in short requests ("snake", "timer") — avoids "a website about snakes". */
  weak?: RegExp;
  web: { body: string; css: string; js: string };
  python?: string;
  options: AppOption[];
  /** Picks option defaults from the request ("unbeatable", "1 to 1000", "quiz about space"). */
  guess?: (text: string) => Partial<Record<string, OptionValue>>;
  config: (o: Record<string, OptionValue>) => Record<string, unknown>;
  accent: string;
}

/** Saved on a project that was built from a blueprint. */
export interface AppChoice {
  id: string;
  accent: string;
  theme: 'auto' | 'light' | 'dark';
  options: Record<string, OptionValue>;
}

const EMOJI_SETS: Record<string, string[]> = {
  animals: ['🐶', '🐱', '🦊', '🐼', '🐸', '🦁', '🐵', '🐧', '🐙', '🦋', '🐢', '🦄'],
  food: ['🍎', '🍕', '🍩', '🍉', '🍔', '🍓', '🌮', '🍪', '🥑', '🍇', '🧁', '🍿'],
  space: ['🚀', '🌍', '🌙', '⭐', '☄️', '🪐', '👽', '🛸', '🌞', '🔭', '🛰️', '🌌'],
  sports: ['⚽', '🏀', '🏏', '🎾', '🏐', '🏈', '🏓', '🥊', '⛳', '🏸', '🎳', '🏒'],
};

export const BLUEPRINTS: Blueprint[] = [
  {
    id: 'tictactoe', title: 'Tic-Tac-Toe', kind: 'game', emoji: '⭕', accent: '#2563eb',
    summary: 'Get three in a row before the computer does.',
    features: ['Play against the computer or a friend', 'Easy, Smart and Unbeatable (minimax) levels', 'Winning line highlight', 'Scoreboard saved on the device', 'Keyboard and touch controls', 'Light and dark mode'],
    match: /\btic[\s-]*tac[\s-]*toe\b|\btictactoe\b|\bnoughts?\s*(?:and|&|n)\s*crosses\b|\bx\s*(?:and|&|n)\s*o\s+game\b/i,
    web: { body: tttBody, css: tttCss, js: tttJs }, python: tttPy,
    options: [
      { key: 'mode', label: 'Starts in', choices: [{ value: 'cpu', label: 'vs Computer' }, { value: '2p', label: '2 Players' }], default: 'cpu' },
      { key: 'level', label: 'Computer level', choices: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Smart' }, { value: 'hard', label: 'Unbeatable' }], default: 'medium' },
    ],
    guess: (t) => ({
      ...(/\b(?:2|two)[\s-]*players?\b|\bwith\s+(?:a\s+)?friends?\b|\bmultiplayer\b/i.test(t) ? { mode: '2p' } : {}),
      ...(/\bunbeatable|impossible|hard|minimax|\bai\b/i.test(t) ? { level: 'hard' } : /\beasy|kids?|beginner/i.test(t) ? { level: 'easy' } : {}),
    }),
    config: (o) => ({ mode: o.mode, level: o.level }),
  },
  {
    id: 'snake', title: 'Snake', kind: 'game', emoji: '🐍', accent: '#16a34a',
    summary: 'Eat the food, grow longer and don’t hit the walls.',
    features: ['Smooth canvas game', 'Swipe, arrow keys or on-screen buttons', 'Three speeds', 'Pause and resume', 'Best score saved on the device', 'Light and dark mode'],
    match: /\bsnake\s+(?:game|xenzia)\b|\b(?:game\s+of|classic|retro|nokia)\s+snake\b/i,
    weak: /\bsnakes?\b/i,
    web: { body: snakeBody, css: snakeCss, js: snakeJs },
    options: [{ key: 'speed', label: 'Starting speed', choices: [{ value: 'relaxed', label: 'Relaxed' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }], default: 'normal' }],
    guess: (t) => (/\b(?:fast|hard)\b/i.test(t) ? { speed: 'fast' } : /\b(?:slow|easy|relaxed|kids?)\b/i.test(t) ? { speed: 'relaxed' } : {}),
    config: (o) => ({ speed: o.speed }),
  },
  {
    id: 'memory', title: 'Memory Match', kind: 'game', emoji: '🃏', accent: '#7c3aed',
    summary: 'Flip two cards at a time and find all the pairs.',
    features: ['12, 16 or 20 cards', 'Smooth card-flip animation', 'Move counter and timer', 'Best result per board size', 'Light and dark mode'],
    match: /\bmemory\s+(?:game|match(?:ing)?|cards?)\b|\bmatching\s+(?:game|pairs|cards)\b|\b(?:card|pair)s?\s+matching\b|\bconcentration\s+game\b|\bflip\s+(?:the\s+)?cards?\s+game\b/i,
    web: { body: memoryBody, css: memoryCss, js: memoryJs },
    options: [{ key: 'emoji', label: 'Card pictures', choices: [{ value: 'animals', label: 'Animals' }, { value: 'food', label: 'Food' }, { value: 'space', label: 'Space' }, { value: 'sports', label: 'Sports' }], default: 'animals' }],
    guess: (t) => ({ ...(/\bfood|fruit/i.test(t) ? { emoji: 'food' } : /\bspace|planet/i.test(t) ? { emoji: 'space' } : /\bsports?|cricket|football/i.test(t) ? { emoji: 'sports' } : {}) }),
    config: (o) => ({ emoji: EMOJI_SETS[String(o.emoji)] ?? EMOJI_SETS.animals }),
  },
  {
    id: 'rps', title: 'Rock Paper Scissors', kind: 'game', emoji: '✊', accent: '#ea580c',
    summary: 'Pick your move — can you beat the computer?',
    features: ['Animated hands', 'Endless or best-of-5 match', 'Score and recent rounds', 'Keyboard shortcuts (R, P, S)', 'Light and dark mode'],
    match: /\brock[\s,-]*paper[\s,-]*(?:and\s+|&\s*)?scissors?\b|\brps\s+game\b|\bstone[\s,-]*paper[\s,-]*(?:and\s+)?scissors?\b/i,
    web: { body: rpsBody, css: rpsCss, js: rpsJs }, python: rpsPy,
    options: [],
    config: () => ({}),
  },
  {
    id: 'g2048', title: '2048', kind: 'game', emoji: '🔢', accent: '#ea580c',
    summary: 'Slide the tiles, merge equal numbers and reach 2048.',
    features: ['Swipe or arrow keys', 'Classic 4×4 or bigger 5×5 board', 'Score and best score saved on the device', 'One-step undo', 'Game saved if you close the page', 'Light and dark mode'],
    match: /\b2048\b/i,
    web: { body: g2048Body, css: g2048Css, js: g2048Js },
    options: [{ key: 'size', label: 'Board', choices: [{ value: 4, label: 'Classic 4×4' }, { value: 5, label: 'Big 5×5' }], default: 4 }],
    guess: (t) => (/\b5\s*[x×]\s*5\b|\bbig(?:ger)?\s+board\b/i.test(t) ? { size: 5 } : {}),
    config: (o) => ({ size: Number(o.size) === 5 ? 5 : 4 }),
  },
  {
    id: 'hangman', title: 'Hangman', kind: 'game', emoji: '🪢', accent: '#7c3aed',
    summary: 'Guess the hidden word one letter at a time.',
    features: ['5 topics or a mixed bag of 75 words', 'On-screen and physical keyboard', 'Figure drawn step by step', 'One hint per word', 'Wins and streak saved on the device', 'Light and dark mode'],
    match: /\bhang[\s-]*man\b|\bguess\s+the\s+word\b|\bword[\s-]+guess(?:ing|er)?(?:\s+game)?\b|\bguess(?:ing)?\s+(?:a\s+|the\s+)?(?:hidden\s+|secret\s+)?words?\b/i,
    web: { body: hangBody, css: hangCss, js: hangJs },
    options: [{ key: 'topic', label: 'Words', choices: [{ value: 'mixed', label: 'Mixed' }, { value: 'animals', label: 'Animals' }, { value: 'countries', label: 'Countries' }, { value: 'fruits', label: 'Fruits' }, { value: 'tech', label: 'Technology' }, { value: 'space', label: 'Space' }], default: 'mixed' }],
    guess: (t) => { const m = /\b(animals?|countr(?:y|ies)|fruits?|tech(?:nology)?|coding|programming|space|planets?)\b/i.exec(t); if (!m) return {}; const w = m[1].toLowerCase(); return { topic: w.startsWith('animal') ? 'animals' : w.startsWith('countr') ? 'countries' : w.startsWith('fruit') ? 'fruits' : /^(?:space|planet)/.test(w) ? 'space' : 'tech' }; },
    config: (o) => ({ topic: o.topic }),
  },
  {
    id: 'typing', title: 'Typing Speed Test', kind: 'game', emoji: '⌨️', accent: '#2563eb',
    summary: 'How many words per minute can you type?',
    features: ['15 s, 30 s, 1 min or 2 min tests', 'Live WPM and accuracy', 'Letters turn green or red as you type', 'Best score per length and recent results', 'No pasting allowed', 'Light and dark mode'],
    match: /\btyping\s+(?:speed\s+)?(?:test|game|tutor|practi[cs]e|trainer|master|app|website)\b|\b(?:wpm|words\s+per\s+minute)\b|\bspeed\s+typing\b|\btype\s+(?:speed|racer)\b|\btyping\s+speed\b/i,
    web: { body: typingBody, css: typingCss, js: typingJs },
    options: [{ key: 'seconds', label: 'Starts with', choices: [{ value: 15, label: '15 seconds' }, { value: 30, label: '30 seconds' }, { value: 60, label: '1 minute' }, { value: 120, label: '2 minutes' }], default: 30 }],
    guess: (t) => (/\b(?:2|two)\s*min/i.test(t) ? { seconds: 120 } : /\b(?:1|one)\s*min|\b60\s*s/i.test(t) ? { seconds: 60 } : /\b15\s*s/i.test(t) ? { seconds: 15 } : {}),
    config: (o) => ({ seconds: Number(o.seconds) || 30 }),
  },
  {
    id: 'flashcards', title: 'Flashcards', kind: 'tool', emoji: '🗂️', accent: '#0d9488',
    summary: 'Learn anything with flip cards — the ones you miss come back.',
    features: ['3D flip cards', '“Again” cards come back a few cards later', 'Add and delete your own cards', 'Progress bar and deck-complete score', 'Space / arrow-key shortcuts', 'Saved on the device'],
    match: /\bflash[\s-]*cards?\b|\bstudy\s+cards?\b|\bspaced\s+repetition\b|\brevision\s+cards?\b|\bmemori[sz](?:e|ation)\s+(?:app|cards?)\b/i,
    web: { body: flashBody, css: flashCss, js: flashJs },
    options: [{ key: 'deck', label: 'Starter deck', choices: [{ value: 'capitals', label: 'World capitals' }, { value: 'science', label: 'Science basics' }, { value: 'english', label: 'English vocabulary' }, { value: 'code', label: 'Coding basics' }, { value: 'empty', label: 'Empty — my own cards' }], default: 'capitals' }],
    guess: (t) => (/\bscience|physics|chemistry|biology\b/i.test(t) ? { deck: 'science' } : /\benglish|vocab|words?\b/i.test(t) ? { deck: 'english' } : /\bcod(?:e|ing)|programming|javascript|python\b/i.test(t) ? { deck: 'code' } : /\bcapitals?|countries|geography\b/i.test(t) ? { deck: 'capitals' } : /\b(?:my\s+own|empty|blank)\b/i.test(t) ? { deck: 'empty' } : {}),
    config: (o) => ({ deck: o.deck }),
  },
  {
    id: 'habits', title: 'Habit Tracker', kind: 'tool', emoji: '✅', accent: '#16a34a',
    summary: 'Build good habits one day at a time.',
    features: ['Tick habits for each of the last 7 days', 'Current and best streak per habit', 'Today’s progress ring', 'Custom emoji per habit', 'Saved on the device', 'Light and dark mode'],
    match: /\bhabits?\s+(?:tracker|tracking|app|builder|checker|log|planner|calendar)\b|\btrack(?:ing)?\s+(?:my\s+|daily\s+)?habits\b|\bstreak\s+tracker\b|\bdaily\s+habits?\b/i,
    weak: /\bhabits?\b/i,
    web: { body: habitsBody, css: habitsCss, js: habitsJs },
    options: [{ key: 'starter', label: 'Start with', choices: [{ value: 'examples', label: 'A few example habits' }, { value: 'empty', label: 'An empty list' }], default: 'examples' }],
    guess: (t) => (/\b(?:empty|blank|no\s+examples)\b/i.test(t) ? { starter: 'empty' } : {}),
    config: (o) => ({ starter: o.starter }),
  },
  {
    id: 'notes', title: 'Notes', kind: 'tool', emoji: '📝', accent: '#ca8a04',
    summary: 'Quick notes that save as you type.',
    features: ['Autosave while typing', 'Search across all notes', 'Pin, colour and word count', 'Delete with Undo', 'Download a note as a .txt file', 'Saved on the device'],
    match: /\bnotes?[\s-]+(?:app|application|taking|maker|keeper|pad|website|manager|book)\b|\bnote[\s-]?taking\b|\bnotepad\b|\bsticky\s+notes?\b|\bnotebook\s+app\b|\bkeep\s+notes\b/i,
    weak: /\bnotes\b/i,
    web: { body: notesBody, css: notesCss, js: notesJs },
    options: [{ key: 'starter', label: 'Start with', choices: [{ value: 'examples', label: 'A welcome note' }, { value: 'empty', label: 'No notes' }], default: 'examples' }],
    guess: (t) => (/\b(?:empty|blank)\b/i.test(t) ? { starter: 'empty' } : {}),
    config: (o) => ({ starter: o.starter }),
  },
  {
    id: 'weather', title: 'Weather', kind: 'tool', emoji: '🌤️', accent: '#0284c7',
    summary: 'Live weather and a 7-day forecast for any city.',
    features: ['Live data from Open-Meteo (free, no API key)', 'Search any city or use your location', 'Now, next 24 hours and 7 days', 'Humidity, wind, rain chance, sunrise and sunset', '°C / °F and recent cities', 'Clear message when offline'],
    match: /\bweather\s+(?:app|application|website|site|dashboard|forecast|checker|widget|report|page|tracker)\b|\bweather\b[^.]{0,30}\b(?:app|forecast)\b|\bforecast\s+app\b/i,
    weak: /\bweather\b/i,
    web: { body: weatherBody, css: weatherCss, js: weatherJs },
    options: [
      { key: 'city', label: 'Opens on', choices: ['Hyderabad', 'Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Kolkata', 'London', 'New York', 'Tokyo', 'Sydney', 'Dubai'].map((c) => ({ value: c, label: c })), default: 'Hyderabad' },
      { key: 'units', label: 'Units', choices: [{ value: 'c', label: '°C' }, { value: 'f', label: '°F' }], default: 'c' },
    ],
    guess: (t) => {
      const city = ['Hyderabad', 'Delhi', 'Mumbai', 'Bengaluru', 'Chennai', 'Kolkata', 'London', 'New York', 'Tokyo', 'Sydney', 'Dubai'].find((c) => new RegExp(`\\b${c}\\b`, 'i').test(t)) ?? (/\bbangalore\b/i.test(t) ? 'Bengaluru' : undefined);
      return { ...(city ? { city } : {}), ...(/\bfahrenheit|°\s*f\b/i.test(t) ? { units: 'f' } : {}) };
    },
    config: (o) => ({ city: o.city, units: o.units }),
  },
  {
    id: 'dice', title: 'Dice Roller', kind: 'tool', emoji: '🎲', accent: '#dc2626',
    summary: 'Roll up to six dice — fair, fast and fun.',
    features: ['1–6 dice with 4, 6, 8, 12 or 20 sides', 'Real dice faces with pips for d6', 'Hold dice between rolls', 'Fair random numbers (crypto)', 'Roll history and doubles', 'Light and dark mode'],
    match: /\bdice\s+(?:roller|rolling|game|app|simulator|thrower)\b|\broll(?:ing)?\s+(?:a\s+|the\s+|two\s+)?dic?e\b|\bdie\s+roller\b|\bd20\b/i,
    weak: /\bdice\b/i,
    web: { body: diceBody, css: diceCss, js: diceJs },
    options: [{ key: 'sides', label: 'Dice type', choices: [{ value: 6, label: 'd6 (normal)' }, { value: 4, label: 'd4' }, { value: 8, label: 'd8' }, { value: 12, label: 'd12' }, { value: 20, label: 'd20' }], default: 6 }],
    guess: (t) => { const m = /\bd(4|8|12|20)\b/i.exec(t); return m ? { sides: Number(m[1]) } : {}; },
    config: (o) => ({ sides: Number(o.sides) || 6 }),
  },
  {
    id: 'tip', title: 'Tip & Bill Splitter', kind: 'tool', emoji: '🧾', accent: '#0d9488',
    summary: 'Work out the tip and split the bill fairly.',
    features: ['Quick tip buttons or a custom %', 'Split between any number of people', 'Round each share up', 'Per-person tip and total', 'Live results while typing', 'Light and dark mode'],
    match: /\btip\s+(?:calculator|calc|splitter|app)\b|\b(?:bill|check|cheque)\s+(?:splitter|split(?:ting)?|calculator)\b|\bsplit\s+(?:the\s+|a\s+)?(?:bill|check)\b|\btip\s+and\s+(?:bill\s+)?split\b/i,
    web: { body: tipBody, css: tipCss, js: tipJs },
    options: [{ key: 'currency', label: 'Currency', choices: [{ value: '₹', label: '₹ Rupee' }, { value: '$', label: '$ Dollar' }, { value: '€', label: '€ Euro' }, { value: '£', label: '£ Pound' }], default: '₹' }],
    guess: (t) => (/\$|dollars?|usd/i.test(t) ? { currency: '$' } : /€|euros?/i.test(t) ? { currency: '€' } : /£|gbp/i.test(t) ? { currency: '£' } : {}),
    config: (o) => ({ currency: o.currency }),
  },
  {
    id: 'age', title: 'Age Calculator', kind: 'tool', emoji: '🎂', accent: '#db2777',
    summary: 'Your exact age, life totals and next birthday.',
    features: ['Exact years, months and days', 'Total months, weeks, days and hours', 'Countdown to the next birthday', 'Weekday you were born and star sign', 'Age on any date', 'Remembers your birth date on the device'],
    match: /\bage\s+(?:calculator|calc|finder|counter)\b|\bcalculate\s+(?:my\s+|your\s+|the\s+)?(?:exact\s+)?age\b|\bhow\s+old\s+am\s+i\b|\bbirthday\s+(?:countdown|calculator)\b/i,
    web: { body: ageBody, css: ageCss, js: ageJs },
    options: [],
    config: () => ({}),
  },
  {
    id: 'guess', title: 'Guess the Number', kind: 'game', emoji: '🎯', accent: '#0d9488',
    summary: 'I’m thinking of a number — can you find it?',
    features: ['Higher / lower with hot, cold and “warmer / colder” hints', 'Four ranges (1–10 to 1–1000) and Easy / Normal / Hard tries', 'Range bar and heat meter that update as you guess', 'One hint per game, give up, repeated-guess warnings', 'Stats: played, win %, streaks, average tries and a chart', 'Best score per range, keyboard shortcuts, light and dark mode'],
    match: /\b(?:number\s+guess(?:ing|er)?|guess(?:ing)?\s+(?:the\s+|a\s+|my\s+)?number|guessing\s+game|higher\s+(?:or|and)\s+lower)\b/i,
    web: { body: guessBody, css: guessCss, js: guessJs }, python: guessPy,
    options: [
      { key: 'max', label: 'Starting range', choices: [{ value: 10, label: '1 to 10' }, { value: 50, label: '1 to 50' }, { value: 100, label: '1 to 100' }, { value: 1000, label: '1 to 1000' }], default: 100 },
      { key: 'level', label: 'Difficulty', choices: [{ value: 'easy', label: 'Easy — unlimited tries' }, { value: 'normal', label: 'Normal — limited tries' }, { value: 'hard', label: 'Hard — very few tries' }], default: 'normal' },
    ],
    guess: (t) => ({
      ...(/\b1000\b/.test(t) ? { max: 1000 } : /\b50\b/.test(t) ? { max: 50 } : /\b(?:1|one)\s*(?:-|to|–)\s*10\b/i.test(t) ? { max: 10 } : {}),
      ...(/\b(?:easy|kids?|beginner)\b/i.test(t) ? { level: 'easy' } : /\b(?:hard|difficult|expert)\b/i.test(t) ? { level: 'hard' } : {}),
    }),
    config: (o) => ({ max: Number(o.max) || 100, level: o.level === 'easy' || o.level === 'hard' ? o.level : 'normal' }),
  },
  {
    id: 'calculator', title: 'Calculator', kind: 'tool', emoji: '🧮', accent: '#111111',
    summary: 'Quick sums with brackets, percentages and history.',
    features: ['Correct order of operations (no eval)', 'Brackets and percentages', 'Live result while typing', 'History you can tap to reuse', 'Full keyboard support', 'Light and dark mode'],
    match: /\b(?:basic|simple|normal|standard|scientific|arithmetic)?\s*calculator\b/i,
    web: { body: calcBody, css: calcCss, js: calcJs }, python: calcPy,
    options: [],
    config: () => ({}),
  },
  {
    id: 'todo', title: 'To-Do List', kind: 'tool', emoji: '✅', accent: '#2563eb',
    summary: 'Plan your day and tick things off.',
    features: ['Add, edit, tick and delete tasks', 'Priority and due dates (overdue in red)', 'Filter and search', 'Progress bar', 'Saved on the device', 'Light and dark mode'],
    match: /\bto[\s-]?do\s+(?:list|app|application|manager|website)\b|\btodo(?:s|\s+list)?\b|\btask\s+(?:list|manager|tracker|planner|app)\b|\bchecklist\s+app\b/i,
    web: { body: todoBody, css: todoCss, js: todoJs }, python: todoPy,
    options: [{ key: 'starter', label: 'Start with', choices: [{ value: 'examples', label: 'A few example tasks' }, { value: 'empty', label: 'An empty list' }], default: 'examples' }],
    config: (o) => ({ starter: o.starter === 'empty' ? [] : [
      { id: 'a1', text: 'Try ticking this task', priority: 'normal', due: '', done: false },
      { id: 'a2', text: 'Add your own task above', priority: 'high', due: '', done: false },
      { id: 'a3', text: 'Delete tasks you no longer need', priority: 'low', due: '', done: true },
    ] }),
  },
  {
    id: 'quiz', title: 'Quiz', kind: 'game', emoji: '❓', accent: '#db2777',
    summary: 'Answer the questions and see how many you get right.',
    features: ['Multiple-choice questions with explanations', 'Optional 20-second timer', 'Score ring and answer review', 'Best score saved', 'Keyboard shortcuts (A–D, Enter)', 'Light and dark mode'],
    match: /\bquiz(?:zes)?\b|\btrivia\b|\bmcq\b|\bmultiple[\s-]choice\s+(?:test|questions?|game)\b/i,
    web: { body: quizBody, css: quizCss, js: quizJs }, python: quizPy,
    options: [{ key: 'topic', label: 'Questions about', choices: QUIZ_BANKS.map((b) => ({ value: b.id, label: b.topic.replace(/ Quiz$/, '') })), default: 'general' }],
    guess: (t) => ({ topic: quizBankFor(t).id }),
    config: (o) => {
      const bank = QUIZ_BANKS.find((b) => b.id === o.topic) ?? QUIZ_BANKS[QUIZ_BANKS.length - 1];
      return { topic: bank.topic, questions: bank.questions };
    },
  },
  {
    id: 'expenses', title: 'Expense Tracker', kind: 'tool', emoji: '💸', accent: '#16a34a',
    summary: 'See where your money goes each month.',
    features: ['Income and expenses with categories', 'Monthly balance and totals', 'Spending-by-category bars', 'Export to CSV', 'Saved on the device', 'Light and dark mode'],
    match: /\bexpenses?\s*(?:tracker|manager|app|calculator|book|log)?\b|\bbudget\s+(?:tracker|planner|app|manager)\b|\bspending\s+tracker\b|\bmoney\s+(?:tracker|manager)\b|\bpersonal\s+finance\b|\bincome\s+(?:and|&)\s+expenses?\b/i,
    web: { body: expBody, css: expCss, js: expJs },
    options: [{ key: 'currency', label: 'Currency', choices: [{ value: '₹', label: '₹ Rupee' }, { value: '$', label: '$ Dollar' }, { value: '€', label: '€ Euro' }, { value: '£', label: '£ Pound' }], default: '₹' }],
    guess: (t) => (/\$|dollars?|usd/i.test(t) ? { currency: '$' } : /€|euros?/i.test(t) ? { currency: '€' } : /£|pounds?\s+sterling|gbp/i.test(t) ? { currency: '£' } : {}),
    config: (o) => ({ currency: o.currency, categories: ['Food', 'Transport', 'Shopping', 'Bills', 'Education', 'Health', 'Fun', 'Other'] }),
  },
  {
    id: 'timer', title: 'Focus Timer', kind: 'tool', emoji: '⏱️', accent: '#dc2626',
    summary: 'Pomodoro focus sessions with breaks, history and a stopwatch.',
    features: ['Focus, short and long breaks — automatic long break every 4 sessions', 'Custom lengths, auto-start, sound and desktop notifications', '“What are you working on?” label saved with each session', 'Today’s sessions, minutes, day streak and a 7-day chart', '+1 minute, skip, keyboard shortcuts; survives a page reload', 'Stopwatch with laps, light and dark mode'],
    match: /\bpomodoro\b|\bstop\s*watch\b|\b(?:focus|study|countdown|kitchen)\s+timer\b|\btimer\s+(?:app|website)\b/i,
    weak: /\btimer\b/i,
    web: { body: timerBody, css: timerCss, js: timerJs },
    options: [
      { key: 'focus', label: 'Focus length', choices: [{ value: 15, label: '15 minutes' }, { value: 25, label: '25 minutes' }, { value: 45, label: '45 minutes' }, { value: 50, label: '50 minutes' }, { value: 90, label: '90 minutes' }], default: 25 },
      { key: 'short', label: 'Short break', choices: [{ value: 5, label: '5 minutes' }, { value: 10, label: '10 minutes' }], default: 5 },
    ],
    guess: (t) => { const m = /\b(15|25|45|50|90)\s*(?:-\s*)?(?:min|minutes?)\b/i.exec(t); const b = /\b(5|10)\s*(?:-\s*)?(?:min|minutes?)\s+breaks?\b/i.exec(t); return { ...(m ? { focus: Number(m[1]) } : {}), ...(b ? { short: Number(b[1]) } : {}) }; },
    config: (o) => ({ focus: Number(o.focus) || 25, short: Number(o.short) || 5 }),
  },
  {
    id: 'converter', title: 'Unit Converter', kind: 'tool', emoji: '📏', accent: '#0d9488',
    summary: 'Length, weight, temperature, speed, data and more.',
    features: ['7 categories, 35 units', 'Live conversion while typing', 'Swap units in one tap', 'Shows every other unit at once', 'Remembers your last units', 'Light and dark mode'],
    match: /\bunits?\s+convert(?:er|or|ing)\b|\bconvert(?:er|ing)?\s+(?:between\s+)?units\b|\b(?:length|weight|measurement|speed|distance)\s+convert(?:er|or)\b|\bkm\s+to\s+miles?\b/i,
    web: { body: convBody, css: convCss, js: convJs },
    options: [{ key: 'category', label: 'Opens on', choices: ['Length', 'Weight', 'Temperature', 'Volume', 'Speed', 'Data', 'Time'].map((c) => ({ value: c, label: c })), default: 'Length' }],
    guess: (t) => (/\btemperature|celsius|fahrenheit/i.test(t) ? { category: 'Temperature' } : /\bweight|kg|pounds?\b/i.test(t) ? { category: 'Weight' } : {}),
    config: (o) => ({ category: o.category }),
  },
  {
    id: 'bmi', title: 'BMI Calculator', kind: 'tool', emoji: '⚖️', accent: '#2563eb',
    summary: 'Check your body mass index in seconds.',
    features: ['Metric and imperial units', 'Colour scale with your position', 'Healthy weight range for your height', 'Input checks for realistic values', 'Light and dark mode'],
    match: /\bbmi\b|\bbody\s+mass\s+index\b/i,
    web: { body: bmiBody, css: bmiCss, js: bmiJs }, python: bmiPy,
    options: [],
    config: () => ({}),
  },
  {
    id: 'password', title: 'Password Generator', kind: 'tool', emoji: '🔐', accent: '#111111',
    summary: 'Strong, random passwords with one tap.',
    features: ['Secure randomness (crypto)', 'Length 6–48 and character options', 'Avoid look-alike characters', 'Strength meter', 'Copy button and recent list', 'Light and dark mode'],
    match: /\bpassword\s+(?:generat(?:or|e|ing)|maker|creator)\b|\bgenerat(?:e|or|ing)\s+(?:a\s+)?(?:strong\s+|random\s+|secure\s+)?passwords?\b|\brandom\s+passwords?\b/i,
    web: { body: pwBody, css: pwCss, js: pwJs }, python: pwPy,
    options: [],
    config: () => ({}),
  },
];

export const byBlueprintId = (id: string) => BLUEPRINTS.find((b) => b.id === id);

/** Calculators that are better served by a dedicated flowchart recipe (interest, grade, age…). */
const SPECIAL_CALC = /\b(?:interest|emi|loan|mortgage|age|grade|gpa|cgpa|percentage|discount|tax|gst|tip|salary|electricity|bill|area|perimeter|volume|speed|fuel|calorie|marks?)\s+calculator\b/i;

export interface BlueprintMatch { blueprint: Blueprint; options: Record<string, OptionValue>; stack: AppStack }

/** Finds the built-in app a request is asking for, or null. Step-by-step logic is never matched here. */
export function matchBlueprint(text: string): BlueprintMatch | null {
  const t = text.trim();
  if (!t) return null;
  const words = t.split(/\s+/).length;
  // "a website about snakes", "information about timers" — topics, not apps.
  const aboutTopic = /\b(?:website|site|page|blog|portfolio|information|info|facts|article)\s+(?:about|on|for)\b/i;
  // The generic calculator goes last so "BMI calculator" finds the BMI app.
  const ordered = [...BLUEPRINTS.filter((b) => b.id !== 'calculator'), ...BLUEPRINTS.filter((b) => b.id === 'calculator')];
  for (const b of ordered) {
    if (b.id === 'calculator' && SPECIAL_CALC.test(t)) continue;
    const strong = b.match.test(t);
    const weak = !strong && !!b.weak && b.weak.test(t) && words <= 8 && !aboutTopic.test(t);
    if (!strong && !weak) continue;
    if (b.id === 'quiz' && /\bquiz\s+(?:about|on)\s+(?:my|our)\b/i.test(t) && /\bportfolio\b/i.test(t)) continue;
    const options = defaultsFor(b);
    for (const [k, v] of Object.entries(b.guess?.(t) ?? {})) if (v !== undefined) options[k] = v;
    const wantsPython = /\bpython\b|\bterminal\b|\bconsole\b|\bcommand[\s-]*line\b|\bcli\b|\.py\b/i.test(t);
    return { blueprint: b, options, stack: wantsPython && b.python ? 'python' : 'html' };
  }
  return null;
}

export function defaultsFor(b: Blueprint): Record<string, OptionValue> {
  return Object.fromEntries(b.options.map((o) => [o.key, o.default]));
}

export function blueprintWorkflow(id: string): Workflow {
  const make = FLOWS[id];
  if (!make) throw new Error(`No flowchart for built-in app “${id}”.`);
  return make();
}

/** Stacks a blueprint can be generated in. */
export function blueprintStacks(b: Blueprint): AppStack[] {
  return b.python ? ['html', 'python'] : ['html'];
}

// ---------- colour helpers ----------
function rgb(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? '2563eb';
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const soft = (hex: string, a: number) => `rgba(${rgb(hex).join(', ')}, ${a})`;
const onColour = (hex: string) => (luminance(hex) > 0.45 ? '#111111' : '#ffffff');

export function colourVars(accent: string) {
  const dark = luminance(accent) < 0.03 ? '#e8e9ee' : accent;
  return {
    __ACCENT__: accent,
    __ACCENT_SOFT__: soft(accent, 0.16),
    __ON_ACCENT__: onColour(accent),
    __ACCENT_DARK__: dark,
    __ACCENT_SOFT_DARK__: soft(dark, 0.2),
    __ON_ACCENT_DARK__: onColour(dark),
  };
}

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const safeJson = (v: unknown) => JSON.stringify(v, null, 2).replace(/</g, '\\u003c');
const pyText = (s: string) => s.replace(/["\\\n\r]/g, '').trim() || 'My app';

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/__[A-Z_]+__/g, (k) => (k in vars ? vars[k] : k));
}

export interface AppGenResult { files: Record<string, string>; warnings: string[] }

/** Generates the project files for a built-in app. */
export function generateApp(choice: AppChoice, stack: StackId, name: string): AppGenResult {
  const b = byBlueprintId(choice.id);
  if (!b) throw new Error(`Unknown built-in app “${choice.id}”.`);
  const options = { ...defaultsFor(b), ...choice.options };
  const title = name.trim() || b.title;
  const warnings: string[] = [];
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || b.id;
  const featureList = b.features.map((f) => `- ${f}`).join('\n');
  const files: Record<string, string> = {};

  let target: AppStack = stack === 'python' ? 'python' : 'html';
  if (target === 'python' && !b.python) {
    warnings.push(`${b.title} needs a screen to play, so it is built as an HTML/CSS/JS web app.`);
    target = 'html';
  } else if (stack !== 'python' && stack !== 'html') {
    warnings.push(`${b.title} is built as plain HTML/CSS/JS (no build step), which runs everywhere — including GitHub Pages and phones.`);
  }

  if (target === 'html') {
    const config = { title, storageKey: `${slug}-${b.id}`, theme: choice.theme, ...b.config(options) };
    const vars = { __TITLE__: escHtml(title), __SUBTITLE__: escHtml(b.summary), ...colourVars(choice.accent) };
    files['index.html'] = fill(pageHtml, { ...vars, __BODY__: b.web.body.replace(/\s+$/, '') });
    files['style.css'] = fill(baseCss, vars) + '\n/* ---- ' + b.title + ' ---- */\n' + b.web.css;
    files['app.js'] = fill(baseJs, { __TITLE__: title.replace(/[<>*/\\]/g, ''), __CONFIG__: safeJson(config) }) + b.web.js;
    files['README.md'] = `# ${title}\n\n${b.summary}\n\nMade with SketchFlow — a complete ${b.kind} built from SketchFlow's tested ${b.title} app.\n\n## Features\n\n${featureList}\n\n## Run it\n\nOpen \`index.html\` in a browser (double-click works), or serve the folder:\n\n\`\`\`bash\npython -m http.server 8000\n# then open http://localhost:8000\n\`\`\`\n\n## Put it online\n\nUpload the three files (\`index.html\`, \`style.css\`, \`app.js\`) to any static host — GitHub Pages, Netlify, Vercel or Cloudflare Pages. No build step is needed.\n\n## Files\n\n| File | What it does |\n| --- | --- |\n| \`index.html\` | The page layout |\n| \`style.css\` | Colours, layout, light/dark mode and animations — change \`--accent\` to restyle |\n| \`app.js\` | The ${b.kind === 'game' ? 'game' : 'app'} logic. \`CONFIG\` at the top holds the settings |\n| \`docs/workflow.svg\` | Flowchart of how it works |\n\nProgress (scores, tasks, settings) is saved in the browser's localStorage on that device only.\n`;
  } else {
    const vars: Record<string, string> = { __TITLE__: pyText(title) };
    if (b.id === 'quiz') {
      const c = b.config(options) as { topic: string; questions: unknown };
      vars.__TOPIC__ = JSON.stringify(c.topic);
      vars.__QUESTIONS__ = JSON.stringify(c.questions, null, 4);
    }
    files['main.py'] = fill(b.python!, vars);
    files['README.md'] = `# ${title}\n\n${b.summary}\n\nMade with SketchFlow — a terminal version of SketchFlow's tested ${b.title} app.\n\n## Features\n\n${featureList.split('\n').filter((l) => !/light and dark|keyboard|animation|touch|canvas/i.test(l)).join('\n')}\n\n## Run it\n\nNeeds Python 3.9 or newer — no extra packages.\n\n\`\`\`bash\npython main.py\n\`\`\`\n\n\`docs/workflow.svg\` shows a flowchart of how it works.\n`;
  }
  return { files, warnings };
}

/** Short description used for the project's requirements/features list. */
export function blueprintRequirements(b: Blueprint, stack: StackId, title: string): Requirements {
  return { title, summary: b.summary, appType: stack === 'python' ? 'script' : 'interactive-web', features: b.features, entities: [], reports: false, integrations: [], stack, stackReason: stack === 'python' ? 'Runs in any terminal with Python 3.' : 'Plain HTML, CSS and JavaScript run in every browser and on phones, with no build step.' };
}

/** Validates an `app` field from storage or an import file (untrusted). */
export function coerceAppChoice(raw: unknown): AppChoice | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const b = typeof r.id === 'string' ? byBlueprintId(r.id) : undefined;
  if (!b) return undefined;
  const options: Record<string, OptionValue> = defaultsFor(b);
  const ro = (r.options && typeof r.options === 'object' ? r.options : {}) as Record<string, unknown>;
  for (const o of b.options) {
    const v = ro[o.key];
    const hit = o.choices.find((c) => c.value === v);
    if (hit) options[o.key] = hit.value;
  }
  const accent = typeof r.accent === 'string' && /^#[0-9a-f]{6}$/i.test(r.accent) ? r.accent : b.accent;
  const theme = r.theme === 'light' || r.theme === 'dark' ? r.theme : 'auto';
  return { id: b.id, accent, theme, options };
}

/** The built-in app for an idea — but never for step-by-step logic, which becomes the user's own flowchart. */
// A study assistant that merely *mentions* quizzes is not the built-in Quiz game:
// study intent outranks an incidental quiz match so the idea reaches the
// understanding pipeline (§9) instead of a topic-picking game.
const STUDY_INTENT = /\b(study\s+(?:assistant|partner|tool)|lecture\s+notes?|revision\s+notes?|notes\s+into\s+quizzes)\b/i;

export function appForIdea(text: string): BlueprintMatch | null {
  const m = matchBlueprint(text);
  if (!m) return null;
  if (m.blueprint.id === 'quiz' && STUDY_INTENT.test(text)) return null;
  return planFlow(text).kind === 'steps' ? null : m;
}
