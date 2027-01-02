// Two things a phone decides for us while hands are on the instrument: whether
// the silent switch mutes the page, and whether the screen goes dark. Each
// owner holds only while it needs to; the last one out puts the phone back.
// Unsupported devices keep their ordinary behaviour, and failures stay quiet.

const audioHolds = new Map();
// A microphone always wins: a "playback" session would mute its capture.
const wanted = () => {
  const types = new Set(audioHolds.values());
  return types.has('play-and-record') ? 'play-and-record' : types.has('playback') ? 'playback' : 'auto';
};
export function holdAudio(owner, type) {
  if (type) audioHolds.set(owner, type); else if (!audioHolds.delete(owner)) return;
  try {
    const session = navigator.audioSession, next = wanted();
    if (session && session.type !== next) session.type = next;
  } catch { /* Read-only or unsupported session: ordinary Web Audio. */ }
}

const screenHolds = new Set();
let lock = null, asking = false, watching = false;
function askForScreen() {
  if (lock || asking || !screenHolds.size || document.visibilityState === 'hidden') return;
  let request;
  try { request = navigator.wakeLock?.request?.('screen'); } catch { return; }
  if (!request) return;
  asking = true;
  request.then(granted => {
    asking = false;
    // Practice may have stopped while the phone was still answering.
    if (!screenHolds.size) { granted.release().catch(() => {}); return; }
    lock = granted;
    granted.addEventListener('release', () => { if (lock === granted) lock = null; });
  }, () => { asking = false; });
}
export function holdScreen(owner, on) {
  if (on) screenHolds.add(owner); else screenHolds.delete(owner);
  if (!watching) {
    watching = true;
    // The phone drops the lock with the page. Take it back only if something
    // the player started is still running.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') askForScreen(); });
  }
  if (screenHolds.size) askForScreen();
  else if (lock) { const held = lock; lock = null; held.release().catch(() => {}); }
}
