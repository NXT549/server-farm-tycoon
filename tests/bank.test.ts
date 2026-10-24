// v0.7 bank (DESIGN §19.2, BK2): one tier-sized loan, repaid from a share of earnings or early in full.
import { describe, expect, it } from 'vitest';
import { foundCompany, loanAmount, loanOwed, repayLoan, sellCompany, takeLoan, takeLoanError, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { runTicks, tick } from '../src/sim/tick';
import { type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const B = BALANCE.bank;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A company serving the guaranteed first contract, so it earns every tick. */
function earning(cash = 1000): GameState {
  const s = stateWith({ seed: 2, cash, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] });
  const offer = s.offers[0];
  if (!offer) throw new Error('no offer');
  s.contracts.push({ ...offer, remaining: offer.duration, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0 });
  s.offers = s.offers.slice(1);
  return s;
}

describe('loan size', () => {
  it('is the largest loan the tier allows', () => {
    expect(loanAmount(stateWith({ tier: 1 }))).toBe(B.loans[0]?.amount);
    expect(loanAmount(stateWith({ tier: 2 }))).toBe(B.loans[0]?.amount);
    expect(loanAmount(stateWith({ tier: 3 }))).toBe(B.loans[1]?.amount);
    expect(loanAmount(stateWith({ tier: 6 }))).toBe(B.loans[2]?.amount);
  });

  it('owes amount × (1 + fee)', () => {
    expect(loanOwed(5000)).toBe(Math.round(5000 * (1 + B.fee)));
  });
});

describe('borrowing and repaying', () => {
  it('adds the cash and records the loan; only one at a time', () => {
    const s = deepFreeze(stateWith({ cash: 1000 }));
    const r = ok(takeLoan(s));
    const amount = loanAmount(s);
    expect(r.cash).toBe(1000 + amount);
    expect(r.bank.loan).toEqual({ amount, owed: loanOwed(amount) });
    expect(takeLoanError(r)).toMatch(/Repay/);
    expect(takeLoan(r).ok).toBe(false);
  });

  it('takes repayShare of what is earned each tick', () => {
    const s = ok(takeLoan(earning()));
    const without = tick(earning()).state;
    const withLoan = tick(s).state;
    const earned = without.lifetimeEarnings - earning().lifetimeEarnings;
    expect(earned).toBeGreaterThan(0);
    expect(withLoan.lifetimeEarnings).toBe(without.lifetimeEarnings); // a loan is not earnings
    expect(s.cash - withLoan.cash).toBeCloseTo(earning().cash - without.cash + earned * B.repayShare, 6);
    expect(withLoan.bank.loan?.owed).toBeCloseTo(loanOwed(loanAmount(s)) - earned * B.repayShare, 6);
  });

  it('takes nothing when nothing is earned, so the loan alone never makes cash negative', () => {
    const s = ok(takeLoan(stateWith({ cash: 0 })));
    const idle = runTicks({ ...s, cash: 0 }, 200).state;
    expect(idle.cash).toBe(0);
    expect(idle.bank.loan?.owed).toBe(s.bank.loan?.owed);
  });

  it('clears the loan once earnings have paid it off, never taking more than owed', () => {
    const s = ok(takeLoan(earning()));
    const nearlyPaid = { ...s, bank: { loan: { amount: 5000, owed: 0.5 }, repaid: 0 } };
    const r = tick(nearlyPaid);
    expect(r.state.bank).toEqual({ loan: null, repaid: 1 });
    expect(r.events.some((e) => e.type === 'toast' && e.text.includes('Loan repaid'))).toBe(true);
    const plain = tick({ ...nearlyPaid, bank: { loan: null, repaid: 0 } }).state;
    expect(plain.cash - r.state.cash).toBeCloseTo(0.5, 6);
  });

  it('repays the whole balance early, if cash covers it', () => {
    const s = ok(takeLoan(stateWith({ cash: 0 })));
    const owed = s.bank.loan?.owed ?? 0;
    expect(repayLoan({ ...s, cash: owed - 1 }).ok).toBe(false);
    const r = ok(repayLoan(deepFreeze({ ...s, cash: owed + 10 })));
    expect(r.cash).toBe(10);
    expect(r.bank).toEqual({ loan: null, repaid: 1 });
    expect(repayLoan(r).ok).toBe(false);
  });

  it('a sold company leaves its debt behind; the next one starts with none', () => {
    const s = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000 });
    s.reputation = 60;
    s.contractsCompleted = 30;
    const sold = ok(sellCompany(ok(takeLoan(s))));
    expect(takeLoan(sold).ok).toBe(false);
    const next = ok(foundCompany(sold));
    expect(next.bank).toEqual({ loan: null, repaid: 0 });
  });

  it('a loan survives a save round trip', () => {
    const s = ok(takeLoan(stateWith({ cash: 500 })));
    const r = deserialize(serialize(s));
    expect(r.ok && r.state.bank).toEqual(s.bank);
  });
});
