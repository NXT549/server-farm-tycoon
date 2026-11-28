// The error dialog (rebuild step 7.4; a Windows 98 error dialog since V21, DESIGN §27.5): what the player sees when
// something the page threw was not caught. It says what happened in one line, and offers the bug report (copy or
// download) and a reload. The game is already stopped (screen 'error' is modal), and the autosave keeps the last
// good copy.
import { useState } from 'preact/hooks';
import type { CapturedError } from '../../diag/errors';
import { Icon, Window } from '../win/kit';

export interface ErrorCardProps {
  error: CapturedError;
  /** The report text, built when asked (it replays the whole log, so it is not made on every render). */
  report: () => string;
  onReload: () => void;
}

type Copied = 'idle' | 'done' | 'failed';

export function ErrorCard({ error, report, onReload }: ErrorCardProps) {
  const [copied, setCopied] = useState<Copied>('idle');

  const copy = (): void => {
    navigator.clipboard.writeText(report()).then(
      () => setCopied('done'),
      () => setCopied('failed'),
    );
  };

  const download = (): void => {
    const url = URL.createObjectURL(new Blob([report()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'server-farm-tycoon-bug-report.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div id="screen" style={{ zIndex: 1000 }}>
      <div id="error-card" class="dialog" role="alertdialog" aria-labelledby="error-title">
        <Window title="Something broke" icon="error">
          <div class="error-body">
            <Icon id="error" big />
            <div>
              <p id="error-title" style={{ margin: '0 0 6px' }}>
                The game stopped so it cannot make things worse. Your last autosave is safe. A bug report helps us fix this: it holds the moves you made and your browser's name, nothing else.
              </p>
              <pre data-testid="error-message">{error.message}</pre>
              <div class="actions">
                <button type="button" class="primary" onClick={copy}>Copy bug report</button>
                <button type="button" onClick={download}>Download it</button>
                <button type="button" onClick={onReload}>Reload the game</button>
                {copied === 'done' ? <span>Copied.</span> : null}
                {copied === 'failed' ? <span>Couldn't copy: use Download.</span> : null}
              </div>
            </div>
          </div>
        </Window>
      </div>
    </div>
  );
}
