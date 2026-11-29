// The Side gigs / Clients program (rebuild step 8.6, spec §7, DESIGN §14.3; list views since V21, DESIGN §27.4): the
// contracts you run and the offer board, as Windows 98 report views, one row each with its button. The view-model
// (app/vm/gigs.ts) decides everything; this draws it.
import type { KeyContext } from '../../input/keys';
import type { ContractVM, GigsVM, OfferVM } from '../../vm/gigs';
import { Btn } from '../Btn';
import { arm, send } from '../shell';
import { Group, Progress, tip } from '../win/kit';

const tileOf = (k: ContractVM, label: string): string => k.tiles.find((t) => t.label === label)?.value ?? '';

function ContractRow({ c, k }: { c: KeyContext; k: ContractVM }) {
  const d = k.cancel;
  return (
    <tr>
      <td title={tip(k.type.rule)}><span class={`client-badge client-${k.type.type}`}>{k.type.label}</span> {k.client}</td>
      <td class="num">{tileOf(k, 'Needs')}</td>
      <td class="num">{tileOf(k, 'Pays')}</td>
      <td class="num">{tileOf(k, 'Left')}</td>
      <td style={{ width: '90px' }} title={`Happiness ${k.happiness}%`}><Progress pct={k.happiness} tone={k.barCls} slim /></td>
      <td class={k.status.tone}>{k.status.text}</td>
      <td class="num">
        {d.armed ? (
          <>
            <button class="small danger" onClick={() => { arm(c.view, null); send(c, d.cmd); }}>{d.sure}</button>{' '}
            <button class="small" onClick={() => arm(c.view, null)}>Keep</button>
          </>
        ) : (
          <button class="small" title={tip(d.title)} onClick={() => arm(c.view, d.key)}>Cancel…</button>
        )}
      </td>
    </tr>
  );
}

function OfferRow({ c, o }: { c: KeyContext; o: OfferVM }) {
  return (
    <tr>
      <td title={tip(o.type.rule)}><span class={`client-badge client-${o.type.type}`}>{o.type.label}</span> {o.client}</td>
      <td class="num">{o.compute}</td>
      <td class={o.fits ? 'pos' : 'muted'}>{o.fits ? 'you have spare' : `spare ${o.spare}`}</td>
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
      <Group caption={`Active · ${vm.active.length} of ${vm.slots}`}>
        {vm.active.length ? (
          <div class="listview">
            <table>
              <thead><tr><th>Client</th><th class="num">Needs</th><th class="num">Pays</th><th class="num">Left</th><th>Happiness</th><th>Status</th><th /></tr></thead>
              <tbody>{vm.active.map((k) => <ContractRow key={k.id} c={c} k={k} />)}</tbody>
            </table>
          </div>
        ) : (
          <div class="empty-state">Nothing running. Take a job below.</div>
        )}
      </Group>
      <Group caption={`Offers · new ones in ${vm.refreshIn}h`}>
        {vm.offers.length ? (
          <div class="listview">
            <table>
              <thead><tr><th>Client</th><th class="num">Needs</th><th>Compute</th><th class="num">Pays</th><th class="num">For</th><th class="num">Total</th><th /></tr></thead>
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
