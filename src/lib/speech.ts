export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speak(text: string, opts: { interrupt?: boolean } = {}) {
  if (!speechSupported()) return;
  const synth = window.speechSynthesis;
  if (opts.interrupt) synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-IN';
  u.rate = 1.05;
  synth.speak(u);
}

/** Must run inside a click handler: browsers only allow audio after a user gesture. */
export function unlockSpeech() {
  if (!speechSupported()) return;
  const u = new SpeechSynthesisUtterance('Voice audio on.');
  u.lang = 'en-IN';
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

export function stopSpeech() {
  if (speechSupported()) window.speechSynthesis.cancel();
}
