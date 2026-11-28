// The Side gigs / Clients program (rebuild step 8.6, spec §7, DESIGN §14.3; since V21 a program, DESIGN §27.4):
// active contracts and the offer board. The view-model decides everything; this draws it. M87 makes them list views.
import type { KeyContext } from '../input/keys';
import type { ClientVM, ContractVM, GigsVM, OfferVM } from '../vm/gigs';
import { Btn } from './Btn';
import { arm, send } from './shell';

function Client({ t }: { t: ClientVM }) {
  return (
    <div class="client-line">
      <span class={`client-badge client-${t.type}`}>{t.label}</span>
      <span class="muted">{t.rule}</span>
    </div>
  );
}

function Contract({ c, k }: { c: KeyContext; k: ContractVM }) {
  const d = k.cancel;
  return (
    <div class="card">
      <div class="row"><span class="title">{k.client}</span><span class={k.status.tone}>{k.status.text}</span></div>
      <Client t={k.type} />
      <div class="stat-grid three">
        {k.tiles.map((t) => <div class="stat-tile" key={t.label}><small>{t.label}</small><b>{t.value}</b></div>)}
      </div>
      <div class="row" style={{ marginTop: '6px' }}><span class="muted">Happiness</span><span class="mono">{k.happiness}%</span></div>
      <div class={`bar ${k.barCls}`}><div style={{ width: `${k.happiness}%` }} /></div>
      <div class="actions">
        {d.armed ? (
          <>
            <button class="small danger" onClick={() => { arm(c.view, null); send(c, d.cmd); }}>{d.sure}</button>
            <button class="small" onClick={() => arm(c.view, null)}>Keep</button>
          </>
        ) : (
          <button class="small ghost" title={d.title} onClick={() => arm(c.view, d.key)}>Cancel…</button>
        )}
      </div>
    </div>
  );
}

function Offer({ c, o }: { c: KeyContext; o: OfferVM }) {
  return (
    <div class="card">
      <div class="row"><span class="title">{o.client}</span><span class="mono">{o.pay}</span></div>
      <Client t={o.type} />
      <div class="lead">
        Needs <b>{o.compute}</b> compute <span class={o.fits ? 'pos' : 'muted'}>({o.fits ? 'you have spare' : `spare: ${o.spare}`})</span> for {o.duration}: {o.total} plus a {o.bonus} bonus.
      </div>
      <div class="actions"><Btn c={c} b={o.take} big /></div>
    </div>
  );
}

export function Gigs({ c, vm }: { c: KeyContext; vm: GigsVM }) {
  return (
    <>
      <div class="lead">{vm.intro}</div>
      <h4>Active · {vm.active.length} of {vm.slots}</h4>
      {vm.active.length ? vm.active.map((k) => <Contract key={k.id} c={c} k={k} />) : <div class="card quiet empty-state">Nothing running. Take a job below.</div>}
      <h4>Offers · new ones in {vm.refreshIn}h</h4>
      {vm.offers.length ? vm.offers.map((o) => <Offer key={o.id} c={c} o={o} />) : <div class="card quiet empty-state">No offers right now. New ones arrive soon.</div>}
    </>
  );
}
