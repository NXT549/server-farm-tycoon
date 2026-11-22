// The error card (rebuild step 7.4): what the player sees when something the page threw was not caught. It says
// what happened in one line, and offers the bug report (copy or download) and a reload. The game is already
// stopped (screen 'error' is modal), and the autosave keeps the last good copy.
import { useState } from 'preact/hooks';
import type { CapturedError } from '../../diag/errors';

export interface ErrorCardProps {
  error: CapturedError;
  /** The report text, built when asked (it replays the whole log, so it is not made on every render). */
  report: () => string;
  onReload: () => void;
}

const card = {
  position: 'fixed', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(8, 10, 16, 0.82)', zIndex: '1000', font: '14px/1.45 system-ui, sans-serif', color: '#e8ecf4',
} as const;
const panel = { width: 'min(560px, 92vw)', background: '#171c28', border: '1px solid #3a4560', borderRadius: '10px', padding: '20px 22px', boxSizing: 'border-box' } as const;
const button = { font: 'inherit', color: 'inherit', background: '#26304a', border: '1px solid #3a4560', borderRadius: '6px', padding: '7px 14px', cursor: 'pointer' } as const;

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
    <div id="error-card" style={card} role="alertdialog" aria-labelledby="error-title">
      <div style={panel}>
        <h2 id="error-title" style={{ margin: '0 0 8px', fontSize: '18px' }}>
          Something broke
        </h2>
        <p style={{ margin: '0 0 12px' }}>The game stopped so it cannot make things worse. Your last autosave is safe. A bug report helps us fix this: it holds the moves you made and your browser's name, nothing else.</p>
        <pre data-testid="error-message" style={{ margin: '0 0 14px', padding: '8px 10px', background: '#0e121b', borderRadius: '6px', whiteSpace: 'pre-wrap', maxHeight: '8em', overflow: 'auto' }}>
          {error.message}
        </pre>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" style={button} onClick={copy}>
            Copy bug report
          </button>
          <button type="button" style={button} onClick={download}>
            Download it
          </button>
          <button type="button" style={button} onClick={onReload}>
            Reload the game
          </button>
          {copied === 'done' ? <span>Copied.</span> : null}
          {copied === 'failed' ? <span>Couldn't copy: use Download.</span> : null}
        </div>
      </div>
    </div>
  );
}
