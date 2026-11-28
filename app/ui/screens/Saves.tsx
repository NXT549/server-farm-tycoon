// The Saves screen and the unopenable-save screen (rebuild step 8.9, docs/ARCHITECTURE.md §2.5). New in the rebuild:
// every slot with its generations, Save now, Load, Delete, Export to a file and Import one. The view-model
// (app/vm/saves.ts) says what each row shows; app/ui/saves.ts does the disk work.
import { useRef } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { EXTENSION } from '../../persist/files';
import { savesVM } from '../../vm/saves';
import { arm, showScreen } from '../shell';

export function SavesScreen({ c }: { c: KeyContext }) {
  const v = c.view;
  const disk = c.saves;
  const fileRef = useRef<HTMLInputElement>(null);
  const vm = savesVM(v.saveList.value, v.slot.value.id, disk ? disk.ageOf : () => 0, v.confirm.value);
  const onFile = (e: Event): void => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again
    if (file && disk) void disk.importFile(file);
  };
  return (
    <div class="panel-screen wide saves-screen">
      <h1>Saves</h1>
      <p class="muted center-text">The game saves itself every 30 seconds of play, into three autosaves that take turns. Save now keeps a copy of your own.</p>
      <div class="row center wrap">
        <button class="primary" onClick={() => void disk?.saveNow()}>Save now</button>
        <button title="Download this game as a file" onClick={() => disk?.exportCurrent()}>Export to a file</button>
        <button title={`Open a ${EXTENSION} file into a new slot`} onClick={() => fileRef.current?.click()}>Import a file</button>
        <input ref={fileRef} type="file" accept={`${EXTENSION},application/json`} style={{ display: 'none' }} onChange={onFile} />
      </div>
      {vm.slots === null ? (
        <div class="muted center-text">Reading your saves…</div>
      ) : vm.slots.length === 0 ? (
        <div class="muted center-text">No saves yet.</div>
      ) : (
        vm.slots.map((s) => (
          <div class={`card ${s.current ? 'hero' : ''}`} key={s.slot}>
            <div class="row">
              <span class="title">{s.name}</span>
              {s.current ? <span class="chip era">playing</span> : s.remove ? (
                s.remove.armed ? (
                  <span>
                    <button class="small danger" onClick={() => void disk?.removeSlot(s.slot)}>Delete it</button>{' '}
                    <button class="small" onClick={() => arm(v, null)}>Keep</button>
                  </span>
                ) : (
                  <button class="small ghost" title="Delete every save in this slot" onClick={() => arm(v, s.remove?.key ?? null)}>Delete…</button>
                )
              ) : null}
            </div>
            {s.rows.map((r) => (
              <div class="slot" key={r.gen}>
                <span class="grow">
                  <b>{r.label}</b> <span class="muted">· {r.when} · {r.size}</span>
                  <br />
                  <span class="muted" style={{ fontSize: '12px' }}>{r.summary}</span>
                </span>
                <button class="small" onClick={() => void disk?.load(r.slot, r.gen)}>Load</button>
              </div>
            ))}
          </div>
        ))
      )}
      <button onClick={() => showScreen(v, 'menu')}>Back</button>
    </div>
  );
}

/** At boot: saves exist for the slot and none of them opens. They are kept, in case a later build can read them. */
export function OldSave({ c }: { c: KeyContext }) {
  const v = c.view;
  return (
    <div class="panel-screen wide">
      <h1>Your save couldn't be opened</h1>
      <ul class="muted">{v.bootFailures.value.map((line) => <li key={line}>{line}</li>)}</ul>
      <p class="muted center-text">They stay on disk, untouched, and Saves still lists them. A new company starts in a slot of its own.</p>
      <button class="primary" onClick={() => showScreen(v, 'menu')}>Start a new company</button>
      <button onClick={() => showScreen(v, 'slots')}>See all saves</button>
    </div>
  );
}
