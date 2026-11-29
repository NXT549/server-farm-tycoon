// The debug window (rebuild step 8.12, DESIGN §27.7, decision RB-L11; spec §12): DEV builds only, opened with `
// and loaded by dynamic import, so a production build never carries it. The legacy debug panel's buttons, each a
// `debug` command through the store (or a skip of ticks), and a few numbers about the game and the frame.
import type { FunctionComponent } from 'preact';
import { BALANCE, EVENT_KINDS, type EventKind } from '../../content/index';
import type { DebugOp } from '../../core/commands/company';
import type { PerfSnapshot } from '../diag/perf';
import type { KeyContext } from '../input/keys';
import { formatMoney } from '../text/format';
import { send } from '../ui/shell';
import { Window } from '../ui/win/kit';

const EVENT_LABEL: Record<EventKind, string> = { heatwave: 'heatwave', flicker: 'power flicker', spike: 'traffic spike' };
const MS_PER_SECOND = 1000; // unit conversion, not a tunable

export interface DebugDeps {
  perf: () => PerfSnapshot;
  /** The last room frame's draw time, ms. */
  drawMs: () => number;
  /** Component renders so far (app/diag/renders.ts). */
  renders: () => number;
}

export function createDebugWindow(deps: DebugDeps): FunctionComponent<{ c: KeyContext }> {
  return function DebugWindow({ c }) {
    c.store.rev.value;
    const v = c.view;
    const w = c.store.game.world;
    const dbg = v.debug.value;
    const op = (o: DebugOp): void => void send(c, { t: 'debug', ...o });
    const perf = deps.perf();
    const fps = perf.avgMs > 0 ? Math.round(MS_PER_SECOND / perf.avgMs) : 0;
    return (
      <div class="debug-dock">
        <Window title="Debug" icon="gear" onClose={() => (v.debug.value = { ...dbg, open: false })}>
          <div class="debug-grid">
            <button class="small" onClick={() => op({ op: 'addCash' })}>+{formatMoney(BALANCE.ui.debugCash)} cash</button>
            <button class="small" onClick={() => c.store.advance(BALANCE.ui.debugSkipTicks)}>Skip {BALANCE.ui.debugSkipTicks} ticks</button>
            <button class="small" onClick={() => op({ op: 'eraUp' })}>Era +1 (now {w.era})</button>
            <button class="small" onClick={() => op({ op: 'maxUpgrades' })}>Max upgrades</button>
            <button class="small" onClick={() => op({ op: 'addPoints' })}>+{BALANCE.ui.debugPoints} ◆</button>
            <button class="small" onClick={() => op({ op: 'sellCompany' })}>Sell company now</button>
            <button class={`small ${w.debug.unlockAll ? 'active' : ''}`} onClick={() => op({ op: 'unlockAll' })}>Unlock all</button>
            <button class={`small ${dbg.temps ? 'active' : ''}`} onClick={() => (v.debug.value = { ...dbg, temps: !dbg.temps })}>Show temperatures</button>
            {EVENT_KINDS.map((k) => (
              <button key={k} class="small" onClick={() => op({ op: 'event', kind: k })}>Trigger {EVENT_LABEL[k]}</button>
            ))}
            <button class="small" onClick={() => op({ op: 'ddos' })}>Trigger DDoS</button>
          </div>
          <div class="mono muted">next event at tick {w.events.nextAt} · DDoS at {w.ddos.nextAt || 'n/a'}</div>
          <div class="mono muted">seed {w.seed} · tick {w.tick} · hash {c.store.hash()}</div>
          <div class="mono muted">{fps} fps · p95 {perf.p95Ms.toFixed(1)} ms · room {deps.drawMs().toFixed(2)} ms · {deps.renders()} renders</div>
        </Window>
      </div>
    );
  };
}
