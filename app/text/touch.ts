// Words for a touch screen (M103): the tutorial and hints talk about clicks and keys, which a phone has not got.
// Pure: it rewrites a sentence, so the one text serves both.

/** The same sentence for a finger: "Click" becomes "Tap", key hints go, the Cancel button stands in for Esc. */
export function touchWords(text: string): string {
  return text
    .replace(/Right-click or `Esc` puts/g, 'Cancel in the toolbar puts')
    .replace(/Press `Space`, or the play button down here\./g, 'Tap the play button in the rail.')
    .replace(/, or press `[^`]+`/g, '')
    .replace(/\bClick\b/g, 'Tap')
    .replace(/\bclick\b/g, 'tap');
}
