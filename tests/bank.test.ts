// v0.7 bank (DESIGN §19.2): one tier-sized loan, repaid in daily instalments or early in full.
import { describe, expect, it } from 'vitest';
import { foundCompany, loanAmount, loanTerms, repayLoan, sellCompany, takeLoan, takeLoanError, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { runTicks } from '../src/sim/tick';
import { type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const B = BALANCE.bank;
const DAY = BALANCE.time.ticksPerDay;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

describe('loan size and terms', () => {
  it('is the largest loan the tier allows', () => {
    expect(loanAmount(stateWith({ tier: 1 }))).toBe(B.loans[0]?.amount);
    expect(loanAmount(stateWith({ tier: 2 }))).toBe(B.loans[0]?.amount);
    expect(loanAmount(stateWith({ tier: 3 }))).toBe(B.loans[1]?.amount);
    expect(loanAmount(stateWith({ tier: 6 }))).toBe(B.loans[2]?.amount);
  });

  it('repays amount × (1 + fee) over termDays', () => {
    const t = loanTerms(5000);
    expect(t.owed).toBe(Math.round(5000 * (1 + B.fee)));
    expect(t.days).toBe(B.termDays);
    expect(t.perDay * t.days).toBeGreaterThanOrEqual(t.owed);
  });
});

describe('borrowing and repaying', () => {
  it('adds the cash and records the loan; only one at a time', () => {
    const s = deepFreeze(stateWith({ cash: 1000 }));
    const r = ok(takeLoan(s));
    const amount = loanAmount(s);
    expect(r.cash).toBe(1000 + amount);
    expect(r.bank.loan).toEqual({ amount, owed: loanTerms(amount).owed, perDay: loanTerms(amount).perDay, daysLeft: B.termDays });
    expect(takeLoanError(r)).toMatch(/Repay/);
    expect(takeLoan(r).ok).toBe(false);
  });

  it('takes one instalment at the end of each day and clears the loan after the last', () => {
    const s = ok(takeLoan(stateWith({ cash: 100_000 })));
    const loan = s.bank.loan;
    if (!loan) throw new Error('no loan');
    const oneDay = runTicks(s, DAY).state;
    expect(oneDay.bank.loan?.owed).toBe(loan.owed - loan.perDay);
    expect(oneDay.bank.loan?.daysLeft).toBe(B.termDays - 1);
    const done = runTicks(s, DAY * B.termDays).state;
    expect(done.bank.loan).toBeNull();
    expect(done.bank.repaid).toBe(1);
    const noLoan = runTicks({ ...stateWith({ cash: 100_000 }) }, DAY * B.termDays).state;
    // With no servers, the only difference in cash is exactly what was owed, minus what was borrowed.
    expect(noLoan.cash - done.cash).toBeCloseTo(loan.owed - loan.amount, 6);
  });

  it('instalments can push cash below $0 and start the bankruptcy countdown', () => {
    const s = ok(takeLoan(stateWith({ cash: 0 })));
    const broke = { ...s, cash: 0 };
    const after = runTicks(broke, DAY).state;
    expect(after.cash).toBeLessThan(0);
    expect(after.negativeCashTicks).toBeGreaterThan(0);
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
