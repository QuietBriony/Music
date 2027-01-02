// Keep the screen lit while hands are on the instrument. Each owner holds only
// while it needs to; the last one out gives the screen back. Unsupported
// devices keep their ordinary behaviour, and failures stay quiet.
// The silent switch is the player's own choice, so sound keeps obeying it.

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
  // A phone saving power may refuse. Ask again when practice starts again or the
  // page comes back, not on every frame of a song.
  if (on === screenHolds.has(owner)) return;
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
