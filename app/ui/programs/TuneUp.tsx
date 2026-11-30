// The Tune-up program (M95, DESIGN §27.8.3): the holders down the left with their most worn server, a Status box,
// and the block map. Start sweeps the map for BALANCE.tune.sweepMs of real time, whatever the game speed: bad
// sectors turn up ahead of the head, and a click saves one. At the end the share saved goes to the sim as one
// rack.tune command. The rules of the sweep are app/vm/tuneup.ts; this only keeps time and draws.
import { useEffect, useRef, useState } from 'preact/hooks';
import { BALANCE } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import { canSave, holderBlocks, sweepBlocks, sweepPlan, sweepScore, tuneupVM, type BlockKind, type SweepPlan } from '../../vm/tuneup';
import { Btn } from '../Btn';
import { send } from '../shell';
import { Group, Icon, Progress } from '../win/kit';

const T = BALANCE.tune;
const PERCENT = 100;

interface Sweep {
  holder: number;
  plan: SweepPlan;
  base: BlockKind[];
  started: number;
  p: number;
  saved: Set<number>;
}

const LEGEND: [BlockKind, string][] = [['tuned', 'Healthy'], ['worn', 'Worn'], ['moved', 'Tuned'], ['bad', 'Bad sector'], ['saved', 'Saved'], ['free', 'Free']];

export function TuneUp({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const vm = tuneupVM(g, c.view.tuneHolder.value);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const live = useRef<Sweep | null>(null);
  live.current = sweep;

  // The sweep keeps real time: one frame at a time until the head reaches the end, then the outcome is sent.
  useEffect(() => {
    if (!sweep) return;
    let frame = 0;
    const step = (): void => {
      const s = live.current;
      if (!s) return;
      const p = Math.min(1, (performance.now() - s.started) / T.sweepMs);
      if (p < 1) {
        // A functional update, so a click between two frames is never overwritten.
        setSweep((prev) => (prev ? { ...prev, p } : prev));
        frame = requestAnimationFrame(step);
        return;
      }
      const score = sweepScore(s.plan, s.saved);
      const ok = send(c, { t: 'rack.tune', rack: s.holder, score });
      setResult(ok ? `Saved ${s.plan.bad.filter((b) => s.saved.has(b.at)).length} of ${s.plan.bad.length} bad sectors: +${Math.round((T.base + Math.min(1, score) * T.extra) * PERCENT)}% compute for ${T.ticks}h` : 'The tune-up could not finish (see the Log)');
      setSweep(null);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [sweep === null]);

  const start = (): void => {
    if (vm.selected === 'all' || !vm.start || vm.start.off || sweep) return;
    const e = g.world.entities[vm.selected];
    if (!e) return;
    const base = holderBlocks(e);
    setResult(null);
    setSweep({ holder: e.id, plan: sweepPlan(e.id, g.world.tick, base.length), base, started: performance.now(), p: 0, saved: new Set() });
  };
  const click = (i: number): void => {
    setSweep((prev) => (prev && canSave(prev.plan, i, prev.p, prev.saved) ? { ...prev, saved: new Set([...prev.saved, i]) } : prev));
  };
  const blocks = sweep ? sweepBlocks(sweep.base, sweep.plan, sweep.p, sweep.saved) : vm.blocks;

  return (
    <div class="tuneup">
      <div class="listview tuneup-list">
        <table>
          <thead><tr><th>Holder</th><th>Most worn</th><th /></tr></thead>
          <tbody>
            {vm.holders.map((h) => (
              <tr key={String(h.id)} class={h.id === vm.selected ? 'sel' : ''} onClick={() => { if (!sweep) c.view.tuneHolder.value = h.id; }}>
                <td title={h.tuned ?? undefined}>{h.id === 'all' ? <Icon id="drive" /> : null} {h.label}</td>
                <td style={{ width: '70px' }}><Progress pct={h.wearPct} tone={h.worn ? 'bad' : ''} slim title={`${h.wearPct}% worn`} /></td>
                <td class={h.worn ? 'neg' : 'pos'}>{h.worn ? '!' : h.tuned ? '+' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="tuneup-main">
        <Group caption="Status">
          <div class="row"><span>{vm.status.label}</span><span class="muted">{vm.status.servers} servers · {vm.status.wear}</span></div>
          <div class="row"><span>Costs as a service</span><b class="mono">{vm.status.cost}</b></div>
          {vm.status.bonus ? <div class="row"><span>Tuned</span><b class="pos">{vm.status.bonus}</b></div> : null}
          <div class="lead" style={{ margin: '2px 0 0' }}>{vm.status.reach}</div>
        </Group>
        {blocks ? (
          <div class="blockmap" role="grid" aria-label="Block map">
            {blocks.map((k, i) => <i key={i} class={`blk ${k} ${sweep && Math.floor(sweep.p * sweep.plan.blocks) === i ? 'head' : ''}`} onClick={() => click(i)} />)}
          </div>
        ) : (
          <div class="lead">Pick a rack or shelf in the list to see its block map and run the sweep. All racks has a Quick tune for every worn one.</div>
        )}
        <div class="actions">
          {vm.start ? <button class={`primary ${vm.start.off || sweep ? 'disabled' : ''}`} title={vm.start.title} onClick={start}><Icon id="drive" /> {sweep ? `Tuning… ${Math.floor(sweep.p * PERCENT)}%` : 'Start'}</button> : null}
          {!sweep ? <Btn c={c} b={vm.quick} /> : null}
          {result ? <span class="pos">{result}</span> : null}
        </div>
        <div class="blk-legend">{LEGEND.map(([k, label]) => <span key={k}><i class={`blk ${k}`} /> {label}</span>)}</div>
      </div>
    </div>
  );
}
