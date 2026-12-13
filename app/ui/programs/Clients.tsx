// The Clients program (rebuild step 8.6, spec §7, DESIGN §14.3; list views since V21, DESIGN §27.4; hosting since
// V22, §28.6): the clients you host, each with where it runs, Move… and Cancel…, a warning with Host all while any
// has nowhere to run, and the board of offers and renewals, as Windows 98 report views. The view-model
// (app/vm/gigs.ts) decides everything; this draws it.
import type { KeyContext } from '../../input/keys';
import type { ContractVM, GigsVM, OfferVM } from '../../vm/gigs';
import { Btn } from '../Btn';
import { ClientBadge } from '../parts';
import { arm, send } from '../shell';
import { Group, Icon, Progress } from '../win/kit';

const tileOf = (k: ContractVM, label: string): string => k.tiles.find((t) => t.label === label)?.value ?? '';

function Actions({ c, k }: { c: KeyContext; k: ContractVM }) {
  const d = k.cancel;
  if (d?.armed) {
    return (
      <>
        <button class="small danger" onClick={() => { arm(c.view, null); send(c, d.cmd); }}>{d.sure}</button>{' '}
        <button class="small" onClick={() => arm(c.view, null)}>Keep</button>
      </>
    );
  }
  return (
    <>
      <button class="small" title="Run it on another cluster or site" disabled={k.move.options.length === 0} onClick={() => arm(c.view, k.move.armed ? null : k.move.key)}>Move…</button>
      {d ? <>{' '}<button class="small" title={d.title} onClick={() => arm(c.view, d.key)}>Cancel…</button></> : null}
    </>
  );
}

function ContractRow({ c, k }: { c: KeyContext; k: ContractVM }) {
  return (
    <>
      <tr>
        <td title={k.type.rule}>
          {k.anchor ? <Icon id="gamepad" /> : null}<ClientBadge type={k.type.type} label={k.type.label} /> {k.client}
        </td>
        <td class={k.host.tone} title={k.host.title}>{k.host.text}</td>
        <td class="num">{tileOf(k, 'Needs')}</td>
        <td class="num">{tileOf(k, 'Pays')}</td>
        <td class="num">{tileOf(k, 'Left')}</td>
        <td style={{ width: '90px' }} title={`Happiness ${k.happiness}%`}><Progress pct={k.happiness} tone={k.barCls} slim /></td>
        <td class={k.status.tone}>{k.status.text}</td>
        <td class="num"><Actions c={c} k={k} /></td>
      </tr>
      {k.move.armed ? (
        <tr>
          <td colSpan={8}>
            <span class="muted">Move {k.client} to: </span>
            {k.move.options.map((b) => (
              <span key={JSON.stringify(b.cmd)}>
                <button class={`small ${b.off ? 'disabled' : ''}`} title={b.title} onClick={() => { arm(c.view, null); send(c, b.cmd); }}>{b.label}</button>{' '}
              </span>
            ))}
            <button class="small" onClick={() => arm(c.view, null)}>Keep it here</button>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function OfferRow({ c, o }: { c: KeyContext; o: OfferVM }) {
  return (
    <tr>
      <td title={o.type.rule}>
        <ClientBadge type={o.type.type} label={o.type.label} /> {o.client}
        {o.renewal ? <span class="pos" title={`A client renewing, bigger. The offer lapses in ${o.renewal}.`}> · renewal</span> : null}
      </td>
      <td class="num">{o.compute}</td>
      <td class={o.fits ? 'pos' : 'muted'} title={`Take it and it runs on ${o.goesTo}`}>{o.fits ? o.goesTo : `${o.goesTo} (short)`}</td>
      <td class="num">{o.pay}</td>
      <td class="num">{o.duration}</td>
      <td class="num" title={`plus a ${o.bonus} bonus when it completes`}>{o.total}</td>
      <td class="num"><Btn c={c} b={o.take} /></td>
    </tr>
  );
}

export function Clients({ c, vm }: { c: KeyContext; vm: GigsVM }) {
  return (
    <div class="prog-pane wide">
      <div class="lead">{vm.intro}</div>
      {vm.unhosted ? (
        <div class="row warn-text">
          <span><Icon id="warning" /> {vm.unhosted.count === 1 ? 'A client has' : `${vm.unhosted.count} clients have`} nowhere to run.</span>
          <Btn c={c} b={vm.unhosted.hostAll} />
        </div>
      ) : null}
      <Group caption={`Hosting · ${vm.used} of ${vm.slots} slots`}>
        {vm.active.length ? (
          <div class="listview">
            <table>
              <thead><tr><th>Client</th><th>Runs on</th><th class="num">Needs</th><th class="num">Pays</th><th class="num">Left</th><th>Happiness</th><th>Status</th><th /></tr></thead>
              <tbody>{vm.active.map((k) => <ContractRow key={k.id} c={c} k={k} />)}</tbody>
            </table>
          </div>
        ) : (
          <div class="empty-state">Nobody yet. Take a job below.</div>
        )}
      </Group>
      <Group caption={`Offers · new ones in ${vm.refreshIn}h`}>
        {vm.offers.length ? (
          <div class="listview">
            <table>
              <thead><tr><th>Client</th><th class="num">Needs</th><th>Would run on</th><th class="num">Pays</th><th class="num">For</th><th class="num">Total</th><th /></tr></thead>
              <tbody>{vm.offers.map((o) => <OfferRow key={o.id} c={c} o={o} />)}</tbody>
            </table>
          </div>
        ) : (
          <div class="empty-state">No offers right now. New ones arrive soon.</div>
        )}
      </Group>
    </div>
  );
}
