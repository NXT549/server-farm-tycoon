// The build dock (rebuild step 8.3): what you can build, the closest breakthrough, and the room tools (expand,
// heat and power maps). Hotkeys do the same through the keymap; the mouse path is here.
import type { KeyContext } from '../input/keys';
import { dockVM } from '../vm/dock';
import { pick, pickCableTool, runHud, send } from './shell';

export function Dock({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = dockVM(c.store.game);
  if (!vm || c.view.stage.value === 'map') return <div id="dock" />;
  const tool = c.view.tool.value;
  const overlay = c.view.overlay.value;
  const idea = vm.idea;
  return (
    <div id="dock">
      <div class="glass">
        {vm.groups.map((grp) => (
          <div key={grp.label} class="dock-group">
            <span class="label">{grp.label}</span>
            <div class="dock-items">
              {grp.tools.map((t) => (
                <button key={t.kind} class={`tool ${tool.kind === 'build' && tool.item === t.kind ? 'active' : ''} ${t.poor ? 'poor' : ''}`} title={t.title} onClick={() => pick(c, t.kind)}>
                  <kbd>{t.hotkey}</kbd>
                  <span class="glyph">{t.glyph}</span>
                  <span class="name">{t.name}</span>
                  <span class="price">{t.price}</span>
                </button>
              ))}
              {grp.cable ? (
                <button class={`tool ${tool.kind === 'cable' ? 'active' : ''}`} title={grp.cable.title} onClick={() => pickCableTool(c)}>
                  <kbd>K</kbd>
                  <span class="glyph">🔌</span>
                  <span class="name">Cable</span>
                  <span class="price">{grp.cable.price}</span>
                </button>
              ) : null}
            </div>
          </div>
        ))}
        {idea ? (
          <div class="dock-group">
            <span class="label">Next</span>
            <div class="dock-items">
              <button class="tool locked" title={idea.title} onClick={() => pick(c, idea.kind)}>
                <span class="glyph">{idea.glyph}</span>
                <span class="name">{idea.name}</span>
                <span class="price">{idea.label}</span>
              </button>
            </div>
          </div>
        ) : null}
        <div class="dock-group">
          <span class="label">Room</span>
          <div class="mini-grid">
            <button class={`mini ${vm.expand.poor ? 'poor' : ''}`} title={vm.expand.title} onClick={() => send(c, { t: 'room.expand' })}>↔</button>
            <button class={`mini ${overlay === 'heat' ? 'on' : ''}`} title="Heat map (H): hover a tile for its °C" onClick={() => runHud(c, { k: 'overlay', overlay: 'heat' })}>🌡</button>
            <button class={`mini ${overlay === 'power' ? 'on' : ''}`} title="Power map (P): what draws what" onClick={() => runHud(c, { k: 'overlay', overlay: 'power' })}>⚡</button>
          </div>
        </div>
      </div>
    </div>
  );
}
