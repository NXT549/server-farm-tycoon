// Where a DEV-only window plugs into the desktop (rebuild step 8.12, DESIGN §27.7, decision RB-L11): the debug
// window's component, once main.tsx has loaded it by dynamic import behind import.meta.env.DEV. In a production
// build nothing ever sets it, so the debug code is not in the file at all.
import { signal } from '@preact/signals';
import type { FunctionComponent } from 'preact';
import type { KeyContext } from '../input/keys';

export const debugWindow = signal<FunctionComponent<{ c: KeyContext }> | null>(null);
