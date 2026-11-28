// The top bar (rebuild step 8.2): era, cash, players, power, heat, the clock and the speed buttons.
import type { KeyContext } from '../../input/keys';
import { topBarVM } from '../../vm/hud';
import { setSpeed, setTab, showScreen } from '../shell';

const SPEEDS = [0, 1, 2, 4] as const;

export function TopBar({ c }: { c: KeyContext }) {
  c.store.rev.value; // re-render after every command and tick batch
  const vm = topBarVM(c.store.game);
  const muted = c.view.muted.value;
  return (
    <header id="topbar">
      <div class={`tb tb-era ${c.view.glow.value ? 'glow' : ''}`} title={vm.era.title} onClick={() => setTab(c.view, 'company')}>
        <span class="ic">{vm.era.icon}</span>
        <span><b>{vm.era.name}</b><small>Era {vm.era.id} of {vm.era.of}</small></span>
      </div>
      <div class={`tb tb-cash ${vm.cash.negative ? 'neg' : ''}`} title={vm.cash.title}>
        <span><b>{vm.cash.text}</b><small class={vm.cash.incomePositive ? 'pos' : 'neg'}>{vm.cash.income}</small></span>
      </div>
      <div class="tb tb-players" title={vm.players.title} onClick={() => setTab(c.view, 'studio')}>
        <span class="ic">👥</span>
        <span><b>{vm.players.text}</b><small>{vm.players.label}</small></span>
      </div>
      <div class={`tb tb-meter power ${vm.power.level === 'ok' ? '' : vm.power.level}`} title={vm.power.title}>
        <span class="ic">⚡</span>
        <span><div class="meter"><i style={{ width: `${Math.min(100, 100 * vm.power.load)}%` }} /></div><small>{vm.power.text}</small></span>
      </div>
      <div class={`tb tb-meter heat ${vm.heat.level === 'ok' ? '' : vm.heat.level}`} title={vm.heat.title}>
        <span class="ic">🌡</span>
        <span><b class={vm.heat.level === 'bad' ? 'neg' : vm.heat.level === 'warn' ? 'warn-text' : ''}>{vm.heat.text}</b><small>hottest</small></span>
      </div>
      <div class="spacer" />
      <div class="tb tb-clock" title={vm.clock.title}>
        <span><b>{vm.clock.text}</b><small>{vm.clock.holiday ? <span class="pos">{vm.clock.when}</span> : vm.clock.when}</small></span>
      </div>
      <div class="seg speeds">
        {SPEEDS.map((sp) => (
          <button key={sp} class={vm.speed === sp ? 'active' : ''} title={sp === 0 ? 'Pause (Space)' : `${sp}× speed (key ${sp === 4 ? 3 : sp})`} onClick={() => setSpeed(c, sp)}>
            {sp === 0 ? '⏸' : `${sp}×`}
          </button>
        ))}
      </div>
      <div class="tb-icons">
        <button class="icon" title={`Sound ${muted ? 'off' : 'on'} (M)`} onClick={() => c.actions.toggleMute()}>{muted ? '🔇' : '🔊'}</button>
        <button class="icon" title="Menu: save, new game" onClick={() => (c.saves ? c.saves.openMenu() : showScreen(c.view, 'menu'))}>☰</button>
      </div>
    </header>
  );
}
