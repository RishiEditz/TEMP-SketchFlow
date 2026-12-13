// Turns a runtime error message into an explanation a beginner can act on. Deterministic, offline,
// and deliberately conservative: when no known pattern matches it says so instead of inventing a
// cause. Used by Preview & Testing for JS/TS CLI runs and by the AI panel's fallback.
export interface Diagnosis {
  title: string;
  why: string;
  fix: string;
}

const RULES: Array<{ re: RegExp; make: (m: RegExpMatchArray, code: string) => Diagnosis }> = [
  {
    re: /Unexpected token '?(.)'?|Unexpected end of input/,
    make: (m) => ({ title: 'JavaScript syntax error', why: `The code stops parsing at ${m[1] ? `“${m[1]}”` : 'the end of the file'} — a bracket, quote or comma is usually missing.`, fix: 'Count brackets and quotes around the reported line. A missing `}` at the end of the file is common.' }),
  },
  {
    re: /IndentationError|TabError/,
    make: (m) => ({ title: 'Python: indentation', why: `Python needs consistent indentation; ${m[0]} means a line is aligned differently from its block.`, fix: 'Select the block and re-indent with spaces (4 per level). Do not mix tabs and spaces.' }),
  },
  {
    re: /SyntaxError/,
    make: (m) => ({ title: 'Syntax error', why: `${m[0]} means the code could not be read: usually a missing bracket, quote, colon or comma nearby.`, fix: 'Look at the reported line and the line above it. Balance brackets/quotes and, in Python, end if/for/while/def lines with a colon.' }),
  },
  {
    re: /NameError: name '([^']+)' is not defined/,
    make: (m) => ({ title: `Unknown name “${m[1]}”`, why: `Nothing called “${m[1]}” exists at that point. It may be misspelled, defined later, or only defined inside another function.`, fix: `Check the spelling and define “${m[1]}” before it is used (or import it).` }),
  },
  {
    re: /TypeError: .*not subscriptable|TypeError: '(\w+)' object is not subscriptable/,
    make: () => ({ title: 'Value used like a list/dict', why: 'The code indexes a value with [ ] but that value is not a list, tuple, string or dictionary — often because a function returned None.', fix: 'Print the value just before the indexing to see what it really is, and give it a default (for example `items = items or []`).' }),
  },
  {
    re: /IndexError|list index out of range/,
    make: () => ({ title: 'Index out of range', why: 'The code asked for a position that does not exist in the list. Lists start at 0 and the last item is at length − 1.', fix: 'Check the loop range and the index; use `for item in items` instead of indexing when possible.' }),
  },
  {
    re: /KeyError: '?([^'\n]+)'?/,
    make: (m) => ({ title: `Missing key “${m[1]?.trim()}”`, why: `The dictionary has no entry called “${m[1]?.trim()}”.`, fix: 'Use `dict.get("key", default)` or add the key before reading it.' }),
  },
  {
    re: /ValueError: invalid literal for int\(\) with base 10: '([^']*)'/,
    make: (m) => ({ title: `“${m[1]}” is not a whole number`, why: 'The program tried to convert text to an integer, but the text is not a number (for example empty input or letters).', fix: 'Validate input first, e.g. wrap the conversion in try/except and ask again, or use float() for decimals.' }),
  },
  {
    re: /ZeroDivisionError|division by zero/i,
    make: () => ({ title: 'Division by zero', why: 'A value used as the divisor was 0.', fix: 'Check the divisor before dividing and show a message or use a default when it is 0.' }),
  },
  {
    re: /is not defined|ReferenceError: (\w+) is not defined/,
    make: (m) => ({ title: `Unknown name “${m[1] ?? ''}”`.replace('“”', ''), why: 'A variable or function is used before it exists, or the name is misspelled.', fix: 'Define it before use (declare with let/const, or import it). Watch for typos and capital letters.' }),
  },
  {
    re: /Cannot read propert(?:y|ies) of (?:undefined|null) \(reading '([^']+)'\)/,
    make: (m) => ({ title: `Cannot read “${m[1]}”`, why: `The code read “${m[1]}” from something that is undefined or null — often a value that was never set, or a failed lookup.`, fix: `Check the object just before this line (log it), and guard it, e.g. \`if (obj) obj.${m[1]}\` or optional chaining \`obj?.${m[1]}\`.` }),
  },
  {
    re: /(\w+) is not a function/,
    make: (m) => ({ title: `“${m[1]}” is not a function`, why: `The name “${m[1]}” exists but is not callable — a typo, a missing import, or a value that replaced the function.`, fix: `Check how “${m[1]}” is defined and imported. Do not reuse the same name for a variable.` }),
  },
  {
    re: /Maximum call stack size exceeded|RecursionError/,
    make: () => ({ title: 'Endless recursion', why: 'A function keeps calling itself without a stop condition.', fix: 'Add a base case that returns without calling the function again.' }),
  },
  {
    re: /did not start in time|ran for more than \d+ s/,
    make: () => ({ title: 'The program did not finish', why: 'It kept running without asking for input — usually an endless loop.', fix: 'Check that every while loop changes the value it tests. You can raise the time limit in Settings.' }),
  },
  {
    re: /Modul(?:e)?NotFoundError: No module named '([^']+)'/,
    make: (m) => ({ title: `Package “${m[1]}” is not available`, why: `The program imports “${m[1]}”, which is not installed in the in-browser Python runtime.`, fix: `Use only the standard library and the pre-installed packages, or replace “${m[1]}” with standard-library code. The desktop build can install packages.` }),
  },
  {
    re: /ERR_MODULE_NOT_FOUND|Cannot find module '([^']+)'/,
    make: (m) => ({ title: `Missing module “${m[1] ?? ''}”`, why: 'An import points at a file that does not exist in the project.', fix: 'Check the import path (including ./ and the file extension) and that the file exists in the code editor.' }),
  },
];

export function diagnoseError(message: string, code = ''): Diagnosis | null {
  const text = message.trim();
  if (!text) return null;
  for (const rule of RULES) {
    const m = text.match(rule.re);
    if (m) return rule.make(m, code);
  }
  return null;
}

/** One short line for a log footer: the diagnosis, or an honest "no known cause". */
export function explainLine(message: string, code = ''): string {
  const d = diagnoseError(message, code);
  if (!d) return 'No known cause for this message. The full text is above; the line number in it points at the problem.';
  return `${d.title}: ${d.why} Fix: ${d.fix}`;
}
