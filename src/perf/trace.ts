/**
 * ?perf: measures this machine instead of opening the editor. What it was doing is written down before doing it, so that
 * a machine that freezes half way tells, the next time, where.
 */
const page = typeof window === 'undefined' ? null : window;
export const PERF = !!page && new URLSearchParams(page.location.search).has('perf');

const KEY = 'galerna.perf';

export interface Run {
  /** Milliseconds since the page was opened, and what began then. */
  marks: [number, string][];
  /** Name of the part that was being measured. */
  part: string;
  /** Parts that froze the machine: they are left out from then on. */
  skip: string[];
  ended: boolean;
}

function read(): Run | null {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Run | null;
  } catch {
    return null;
  }
}

/** The last time, if it did not get to the end. */
export const before: Run | null = PERF ? ((r) => (r && !r.ended ? r : null))(read()) : null;
export const run: Run = { marks: [], part: '', skip: before ? [...before.skip, ...(before.part ? [before.part] : [])] : [], ended: false };

export function save(): void {
  if (!PERF) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    // Without storage it cannot be remembered.
  }
}

/** Something begins. Numbers that only count along are not worth a line each. */
export function mark(what: string): void {
  if (!PERF) return;
  const name = what.replace(/\s*\d+\/\d+$/, '');
  if (run.marks.at(-1)?.[1] === name) return;
  run.marks.push([Math.round(performance.now()), name]);
  save();
}

let listener: ((message: string) => void) | null = null;
export const onTrouble = (f: (message: string) => void): void => void (listener = f);
/** Something went wrong, and there will be no picture. */
export function trouble(message: string): void {
  mark(`ERROR: ${message}`);
  listener?.(message);
}
