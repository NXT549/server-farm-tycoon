// Why a command was refused: a code plus the numbers or ids the message needs. The wording lives in
// app/text (rebuild step 7.2); docs/rebuild/codes.md maps each code to the legacy string it replaces.
// Each command group adds its codes in its file under core/commands/.
import type { BuildReasonCode } from '../commands/build';
import type { ServersReasonCode } from '../commands/servers';
import type { CablesReasonCode } from '../commands/cables';
import type { ContractsReasonCode } from '../commands/contracts';
import type { ProgressionReasonCode } from '../commands/progression';
import type { SitesReasonCode } from '../commands/sites';
import type { CompanyReasonCode } from '../commands/company';
import type { ResearchReasonCode } from '../commands/research';
import type { InfraReasonCode } from '../commands/infra';
import type { ScriptsReasonCode } from '../commands/scripts';

export type ReasonCode =
  /** The company went bankrupt: nothing can be done to it. */
  | 'companyBankrupt'
  /** The company was sold: found the next one first. */
  | 'companySold'
  | BuildReasonCode
  | ServersReasonCode
  | CablesReasonCode
  | ContractsReasonCode
  | ProgressionReasonCode
  | SitesReasonCode
  | CompanyReasonCode
  | ResearchReasonCode
  | InfraReasonCode
  | ScriptsReasonCode;

export type Reason = { code: ReasonCode; [param: string]: string | number | boolean | null };
