// Reports › Timeline's words (M97, DESIGN §27.8.5): one line per milestone the history sampler sees happen.
import type { EraId, InfraId } from '../../content/index';
import { eraLabel } from './era';
import { INFRA_TEXT } from './labels';

export const TIMELINE_TEXT = {
  server: 'Your first server comes online',
  contract: 'Your first client signs a contract',
  renewal: 'A client renews for the first time',
  site: 'Your first remote site opens',
  hire: 'Your first researcher joins',
  era: (era: EraId): string => `Moved into ${eraLabel(era)}`,
  project: (id: InfraId): string => `${INFRA_TEXT[id].label} is built`,
};
