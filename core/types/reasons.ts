// Why a command was refused: a code plus the numbers or ids the message needs. The wording lives in
// app/text/en.ts (rebuild step 7.2); docs/rebuild/codes.md maps each code to the legacy string it
// replaces. The union grows as command groups are ported (Phase 4).
export type ReasonCode =
  /** The company went bankrupt: nothing can be done to it. */
  | 'companyBankrupt'
  /** The company was sold: found the next one first. */
  | 'companySold';

export type Reason = { code: ReasonCode; [param: string]: string | number };
