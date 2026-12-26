import { L } from '../core/i18n.js';
import { type Pass, watchPasses } from './passes.js';
import { before, mark, onTrouble, run, save } from './trace.js';

/** One part of the scene, added on top of the ones before it. */
export interface Part {
  name: string;
  on: () => void | Promise<void>;
  /** Taken away again once measured. */
  off?: () => void;
  /** Only measured: it does not stay for the next ones. */
  passing?: boolean;
}

interface Row {
  name: string;
  /** What a whole picture takes, the processor's share of it, and the first one, with its shaders to build. */
  ms: number;
  cpu: number;
  first: number;
  cost: number;
  note?: string;
  passing?: boolean;
}

/** A picture that takes longer than this is too much: the part goes away again. */
const TOO_LONG = 4000;
/** And after this one the report comes with what there is. */
const PATIENCE = 20000;
const median = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const ms = (v: number): string => `${v.toFixed(v < 10 ? 1 : 0)} ms`;

export class Perf {
  /** The graphics chip has not finished the last picture: no other until then. */
  public busy = false;
  private readonly passes = watchPasses();
  private readonly rows: Row[] = [];
  private seen: Pass[] = [];
  private readonly cpuParts = new Map<string, number>();
  private machine: [string, string][] = [];
  private readonly box = document.createElement('div');
  private startedAt = 0;
  private wake: ((r: { total: number; cpu: number }) => void) | null = null;
  private over = false;

  constructor() {
    this.box.id = 'perf';
    document.body.append(this.box);
    this.say(L('Looking at this machine…', 'Mirando este ordenador…'));
    window.addEventListener('unhandledrejection', (e) => mark(`ERROR: ${String(e.reason).slice(0, 160)}`));
    window.addEventListener('error', (e) => mark(`ERROR: ${e.message.slice(0, 160)}`));
    onTrouble((message) => this.finish(message));
  }

  public async look(): Promise<void> {
    mark(L('Looking at this machine', 'Mirando este ordenador'));
    const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { getHighEntropyValues(k: string[]): Promise<Record<string, unknown>> } };
    const gl = document.createElement('canvas').getContext('webgl');
    const named = gl?.getExtension('WEBGL_debug_renderer_info');
    const chip = gl ? String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : L('none', 'ninguna');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
    const info = adapter?.info as (GPUAdapterInfo & { isFallbackAdapter?: boolean }) | undefined;
    const ua = await nav.userAgentData?.getHighEntropyValues(['platform', 'platformVersion', 'architecture', 'fullVersionList']).catch(() => null);
    const mb = (v: number): string => `${Math.round(v / 2 ** 20)} MB`;
    this.machine = [
      [L('Graphics', 'Gráfica'), chip],
      ['WebGPU', info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : L('not available', 'no disponible')],
      [L('Drawn by software', 'Dibuja por software'), info?.isFallbackAdapter || /swiftshader|basic render|llvmpipe/i.test(chip) ? L('YES: no real graphics chip in use', 'SÍ: no se usa una gráfica de verdad') : 'no'],
      [L('Largest buffer / texture', 'Búfer / textura máximos'), adapter ? `${mb(adapter.limits.maxBufferSize)} / ${adapter.limits.maxTextureDimension2D}` : '-'],
      [L('Timestamps', 'Tiempos por pasada'), adapter?.features.has('timestamp-query') ? L('yes', 'sí') : 'no'],
      [L('Processor', 'Procesador'), `${nav.hardwareConcurrency} ${L('threads', 'hilos')}`],
      [L('Memory', 'Memoria'), nav.deviceMemory ? `≥ ${nav.deviceMemory} GB` : '-'],
      [L('Screen', 'Pantalla'), `${window.innerWidth}×${window.innerHeight} × ${window.devicePixelRatio}`],
      [L('System', 'Sistema'), ua ? `${String(ua.platform)} ${String(ua.platformVersion)} ${String(ua.architecture)}` : ''],
      [L('Browser', 'Navegador'), navigator.userAgent],
    ];
  }

  /** Counts the time the processor spends in `method` of `owner`. */
  public time(name: string, owner: object, method: string): void {
    const o = owner as Record<string, (...a: unknown[]) => unknown>;
    const f = o[method];
    o[method] = (...a) => {
      const t = performance.now();
      try {
        return f.apply(owner, a);
      } finally {
        this.cpuParts.set(name, (this.cpuParts.get(name) ?? 0) + performance.now() - t);
      }
    };
  }

  public frameBegins(): void {
    this.startedAt = performance.now();
  }

  /** Waits for the graphics chip, so that pictures never pile up and each one is timed whole. */
  public frameEnds(): void {
    const cpu = performance.now() - this.startedAt;
    this.busy = true;
    const done = (): void => {
      this.busy = false;
      const { wake } = this;
      this.wake = null;
      wake?.({ total: performance.now() - this.startedAt, cpu });
    };
    this.passes.device()?.queue.onSubmittedWorkDone().then(done, done);
  }

  private picture(): Promise<{ total: number; cpu: number }> {
    return new Promise((r) => {
      const late = window.setTimeout(
        () => this.finish(L('one picture took over 20 seconds. Measure again: this part will be left out.', 'un fotograma ha tardado más de 20 segundos. Mide otra vez: esta parte se omitirá.')),
        PATIENCE,
      );
      this.wake = (p) => {
        window.clearTimeout(late);
        r(p);
      };
    });
  }

  private async measure(): Promise<{ ms: number; cpu: number; first: number }> {
    // Whatever was under way when the part came in is not its doing.
    await this.picture();
    const first = (await this.picture()).total;
    if (first > TOO_LONG && (await this.picture()).total > TOO_LONG) return { ms: first, cpu: 0, first };
    const [all, cpus]: [number[], number[]] = [[], []];
    // Slow pictures say what they cost in a few: nobody is to wait for minutes.
    let t0 = performance.now();
    for (let i = 0; i < 3 && performance.now() - t0 < 600; i++) await this.picture();
    t0 = performance.now();
    while (all.length < 2 || (all.length < 40 && performance.now() - t0 < 2000)) {
      const p = await this.picture();
      all.push(p.total);
      cpus.push(p.cpu);
    }
    return { ms: median(all), cpu: median(cpus), first };
  }

  public async measureAll(parts: Part[]): Promise<void> {
    let last = 0;
    const base: Part = { name: L('Always there (sums, sky map, page)', 'Lo que siempre está (cálculos, mapa del cielo, página)'), on: () => {} };
    const all = [base, ...parts];
    for (const [i, part] of all.entries()) {
      if (this.over) return;
      if (run.skip.includes(part.name)) {
        this.rows.push({ name: part.name, ms: 0, cpu: 0, first: 0, cost: 0, note: L('left out: it froze the last time', 'omitido: la última vez se colgó aquí') });
        continue;
      }
      run.part = part.name;
      mark(part.name);
      this.say(`${L('Measuring', 'Midiendo')} ${i + 1}/${all.length}: ${part.name}`);
      // The note has to be on screen, and on disk, before anything can freeze.
      await new Promise((r) => setTimeout(r, 150));
      await part.on();
      const m = await this.measure();
      if (this.over) return;
      const row: Row = { name: part.name, ...m, cost: m.ms - last, passing: part.passing };
      this.rows.push(row);
      if (m.ms > TOO_LONG) {
        row.note = L('too much: taken away again', 'demasiado: retirado');
        part.off?.();
      } else if (part.passing) part.off?.();
      else last = m.ms;
    }
    run.part = '';
    save();
    const whole = last;
    // Where the time of the whole picture goes, once everything is in it.
    this.cpuParts.clear();
    const n = whole > 500 ? 2 : 10;
    await this.picture();
    for (let i = 0; i < n; i++) await this.picture();
    for (const [k, v] of this.cpuParts) this.cpuParts.set(k, v / (n + 1));
    this.passes.begin();
    // The picture under way may have begun before the watch did.
    await this.picture();
    this.busy = true;
    this.seen = await this.passes.end().catch(() => []);
    this.finish();
  }

  private say(text: string): void {
    this.box.className = 'perf-note';
    this.box.textContent = text;
  }

  private finish(problem?: string): void {
    if (this.over) return;
    this.over = this.busy = true;
    const at = run.part;
    if (!problem) run.ended = true;
    mark(L('End', 'Fin'));
    const whole = this.rows.filter((r) => !r.note && !r.passing).at(-1);
    const heat = (v: number): string => `hsl(${Math.round(130 * (1 - Math.min(1, Math.sqrt(Math.max(0, v) / 60))))} 70% 38%)`;
    const lines: string[] = [];
    const root = document.createElement('div');
    root.className = 'perf-card';
    const add = (tag: string, text: string, to: HTMLElement = root): HTMLElement => {
      const e = document.createElement(tag);
      e.textContent = text;
      to.append(e);
      return e;
    };
    const table = (title: string, rows: { name: string; v?: number; text: string }[]): void => {
      if (rows.length === 0) return;
      add('h2', title);
      lines.push('', `## ${title}`);
      const most = Math.max(1, ...rows.map((r) => r.v ?? 0));
      for (const r of rows) {
        const line = add('div', '');
        line.className = 'perf-row';
        add('span', r.name, line);
        const bar = add('span', r.text, line);
        if (r.v !== undefined) bar.style.background = `linear-gradient(90deg, ${heat(r.v)} ${Math.max(1, (100 * Math.max(0, r.v)) / most)}%, transparent 0)`;
        lines.push(`${r.name}: ${r.text}`);
      }
    };
    add('h1', L('Performance heatmap', 'Mapa de calor del rendimiento'));
    const buttons = add('p', '');
    if (problem) lines.push(add('p', `${L('It stopped', 'Se ha parado')}${at ? ` (${at})` : ''}: ${problem}`).textContent!);
    if (whole) lines.push(add('p', `${L('Light version, whole', 'Versión ligera completa')}: ${ms(whole.ms)} (${(1000 / Math.max(whole.ms, 0.1)).toFixed(1)} FPS)`).textContent!);
    if (before) lines.push(add('p', `${L('The last time it stopped at', 'La vez anterior se quedó en')}: ${before.part || before.marks.at(-1)?.[1]}`).textContent!);
    table(L('This machine', 'Este ordenador'), this.machine.map(([name, text]) => ({ name, text })));
    table(
      L('What each part adds to a picture', 'Lo que añade cada parte a un fotograma'),
      this.rows.map((r) => ({ name: r.name, v: r.note && !r.ms ? undefined : r.cost, text: r.note && !r.ms ? r.note : `${r.cost < 0 ? '−' : '+'}${ms(Math.abs(r.cost))} · ${L('in all', 'total')} ${ms(r.ms)} · CPU ${ms(r.cpu)} · ${L('first', 'primero')} ${ms(r.first)}${r.note ? ` · ${r.note}` : ''}` })),
    );
    table(L('Graphics chip, by pass', 'Gráfica, por pasada'), this.seen.slice(0, 24).map((p) => ({ name: p.name, v: p.ms, text: `${ms(p.ms)} · ${(p.tris / 1000).toFixed(0)}k ${L('triangles', 'triángulos')}` })));
    table(L('Processor, by system', 'Procesador, por sistema'), [...this.cpuParts].sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, v, text: ms(v) })));
    table(
      L('Start', 'Arranque'),
      run.marks.map(([t, name], i, l) => ({ name: `${(t / 1000).toFixed(1)} s`, text: `${name}${l[i + 1] ? ` (${ms(l[i + 1][0] - t)})` : ''}` })),
    );
    lines.push('', `${L('Graphics memory asked for since the start (rough)', 'Memoria gráfica pedida desde el inicio (aproximada)')}: ${Math.round(this.passes.bytes() / 2 ** 20)} MB`);
    add('p', lines.at(-1)!);
    const text = lines.join('\n');
    (window as unknown as { __perfReport?: string }).__perfReport = text;
    const copy = add('button', L('Copy report', 'Copiar informe'), buttons) as HTMLButtonElement;
    copy.onclick = () =>
      void navigator.clipboard.writeText(text).then(
        () => (copy.textContent = L('Copied', 'Copiado')),
        () => (copy.textContent = L('Could not copy: select the text', 'No se pudo copiar: selecciona el texto')),
      );
    (add('button', L('Measure again', 'Medir otra vez'), buttons) as HTMLButtonElement).onclick = () => window.location.reload();
    this.box.className = 'perf-full';
    this.box.replaceChildren(root);
  }
}
