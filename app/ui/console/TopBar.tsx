// The top bar (DESIGN §30.2, decision LK1): the era, cash and income as the hero number with a sparkline, the load,
// power and heat, how far the company runs itself, Founder Points, the clock, the speeds, sound and the menu. A click
// on cash opens the Bank. app/vm/console.ts decides everything; this draws it.
import type { IconId } from '../../icons/index';
import type { KeyContext } from '../../input/keys';
import { consoleTopVM } from '../../vm/console';
import { setProgram, setSpeed } from '../shell';
import { Icon, Meter, Sparkline } from '../kit';
import { Menu } from './Menu';

const SPEEDS: readonly { speed: 0 | 1 | 2 | 4; icon: IconId; title: string }[] = [
  { speed: 0, icon: 'pause', title: 'Pause (Space)' },
  { speed: 1, icon: 'play', title: 'Normal speed (1)' },
  { speed: 2, icon: 'fast', title: 'Double speed (2)' },
  { speed: 4, icon: 'faster', title: 'Quadruple speed (3)' },
];
/** The sparkline shows the last two days of client income, hour by hour. */
const SPARK_HOURS = 48;
const PERCENT = 100;

/** The pause and speed buttons, shared with the phone's top bar. */
export function Speeds({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const speed = c.store.game.world.speed;
  return (
    <div class="speeds" data-tut="speeds" role="group" aria-label="Speed">
      {SPEEDS.map((s) => (
        <button key={s.speed} class={`icon ${speed === s.speed ? 'active' : ''}`} title={s.title} aria-label={s.title} onClick={() => setSpeed(c, s.speed)}>
          <Icon id={s.icon} />
        </button>
      ))}
    </div>
  );
}

export function TopBar({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const v = c.view;
  const t = consoleTopVM(g);
  const muted = v.muted.value;
  const spark = v.history.contracts.slice(-SPARK_HOURS);
  return (
    <header class={`topbar ${v.glow.value ? 'glow' : ''}`}>
      <div class="tb-era" title={t.era.title}>
        <span class="tb-era-icon"><Icon id={t.era.icon} /></span>
        <span class="tb-era-text">
          <b>{t.era.name}</b>
          <small>Era {t.era.id} of {t.era.of}</small>
        </span>
      </div>
      <button class="tb-cash" title={`${t.cash.title} Click for the Bank.`} onClick={() => setProgram(v, 'bank')}>
        <span class="tb-label">Cash</span>
        <b class={`hero ${t.cash.negative ? 'neg' : ''}`}>{t.cash.text}</b>
        <span class={`tb-income ${t.cash.incomePositive ? 'pos' : 'neg'}`}>{t.cash.income}</span>
        <Sparkline values={spark} title="Client income, the last two days" />
      </button>
      <div class="tb-cell tb-load" data-tut="stat-clients" title={t.load.title}>
        <span class="tb-label">Load</span>
        <b>{t.load.text}</b>
        <small>{t.load.label}</small>
      </div>
      <div class={`tb-cell tb-power ${t.power.level}`} data-tut="stat-power" title={t.power.title}>
        <span class="tb-label">Power</span>
        <b>{t.power.text}</b>
        <Meter pct={Math.min(PERCENT, PERCENT * t.power.load)} tone={t.power.level === 'ok' ? '' : t.power.level} slim />
      </div>
      <div class={`tb-cell tb-heat ${t.heat.level}`} title={t.heat.title}>
        <span class="tb-label">Hottest</span>
        <b>{t.heat.text}</b>
      </div>
      <button class="tb-cell tb-auto" title={t.automation.title} onClick={() => setProgram(v, 'automation')}>
        <span class="tb-label">Automation</span>
        <b>{t.automation.text}</b>
        <small>{t.automation.sub}</small>
      </button>
      {t.points ? (
        <div class="tb-cell tb-points" title={t.points.title}>
          <span class="tb-label">Founder</span>
          <b class="gold">{t.points.text}</b>
        </div>
      ) : null}
      <div class="tb-spacer" />
      <div class="tb-clock" title={t.clock.title}>
        <b>{t.clock.text}</b>
        <small><Icon id={t.clock.whenIcon} /> {t.clock.when}</small>
      </div>
      <Speeds c={c} />
      <button class="icon ghost" title={`Sound ${muted ? 'off' : 'on'} (M)`} aria-label={`Sound ${muted ? 'off' : 'on'}`} onClick={() => c.actions.toggleMute()}>
        <Icon id={muted ? 'speakerOff' : 'speaker'} />
      </button>
      <button class={`icon ghost tb-menu ${v.menuOpen.value ? 'active' : ''}`} title="Menu: new company, save, load, help, settings" aria-label="Menu" aria-haspopup="menu" onClick={() => (v.menuOpen.value = !v.menuOpen.value)}>
        <Icon id="gear" />
      </button>
      {v.menuOpen.value ? <Menu c={c} /> : null}
    </header>
  );
}
