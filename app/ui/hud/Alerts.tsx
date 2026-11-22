// The alert pills (rebuild step 8.2): problems with their fix on the pill, worst first, at most three.
import type { KeyContext } from '../../input/keys';
import { alertsVM } from '../../vm/hud';
import { runHud } from '../shell';

export function Alerts({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const alerts = alertsVM(c.store.game);
  return (
    <div id="alerts">
      {alerts.map((a) => {
        const button = a.button;
        return (
          <div key={a.text} class={`alert ${a.level}`} title={a.title}>
            <span>{a.icon}</span>
            <span class="txt">{a.text}</span>
            {button ? <button onClick={() => runHud(c, button.action)}>{button.label}</button> : null}
          </div>
        );
      })}
    </div>
  );
}
