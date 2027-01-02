// 共通PWA（sw.js）の登録と、更新の案内。fm.html / index.html / band-room.html で使う。
// 案内を出すのは、開いている画面が前の版のままの時だけ。もう新しい画面なら何も出さない。
// 再生・録音が止まるので、勝手に読み直さない。押した時だけ開き直す。
(() => {
  const check = document.getElementById("br-update-check");
  const status = document.getElementById("br-update-status");
  const say = (text) => { if (status) status.textContent = text; };
  const serviceWorker = navigator.serviceWorker;
  if (!serviceWorker) return;

  let registration = null, bar = null, spoken = null, dismissed = false;

  // この画面が指す部品（Band Roomは <template> の中にもある）。
  const pageFiles = () => [document, ...[...document.querySelectorAll("template")].map((node) => node.content)]
    .flatMap((root) => [...root.querySelectorAll('script[src*="?v="],link[href*="?v="]')])
    .map((node) => new URL(node.getAttribute("src") || node.getAttribute("href"), document.baseURI).href);

  // 部品の番号をPWAに見せ、画面が古くないかを答えてもらう。答えがなければ null。
  const pageIsCurrent = (worker) => new Promise((resolve) => {
    if (!worker) { resolve(null); return; }
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 3000);
    channel.port1.onmessage = (event) => { clearTimeout(timer); resolve(event.data.current); };
    worker.postMessage({ type: "RELEASE_CHECK", files: pageFiles() }, [channel.port2]);
  });

  function reopen(button) {
    button.disabled = true;
    button.textContent = "切り替えています…";
    const waiting = registration?.waiting;
    if (!waiting) { window.location.reload(); return; }
    let done = false;
    const reload = () => { if (!done) { done = true; window.location.reload(); } };
    serviceWorker.addEventListener("controllerchange", reload);
    setTimeout(reload, 4000);
    waiting.postMessage({ type: "SKIP_WAITING" });
  }

  // 案内の高さだけ、画面の下に固定された操作部を上へ逃がす。縦に動く面は、その分だけ余白を足す。
  // まだ隠れている物（再生中だけ出る停止ボタンなど）も、出た時に重ならないように先に逃がす。
  const undo = [], moved = [], done = new Set();
  const set = (node, name, value) => { const before = node.style[name]; undo.push(() => { node.style[name] = before; }); done.add(node); node.style[name] = value; };
  function makeRoom(roots) {
    const room = bar.offsetHeight;
    for (const node of roots.flatMap((root) => [root, ...root.querySelectorAll("*")])) {
      if (bar.contains(node) || done.has(node)) continue;
      const style = getComputedStyle(node), fixed = style.position === "fixed";
      const scrolls = node === document.body || /auto|scroll/.test(style.overflowY);
      if (!scrolls && !fixed) continue;
      const box = node.getBoundingClientRect();
      let pad;
      if (box.height) {
        if (node !== document.body && box.bottom <= window.innerHeight - room) continue;
        pad = scrolls && box.height > window.innerHeight / 2;
        if (!pad && (!fixed || box.height > window.innerHeight * .8)) continue;
      } else { // 隠れていて大きさが分からない物は、下からの位置で見分ける。
        if (!fixed || !(parseFloat(style.bottom) < room)) continue;
        pad = style.top !== "auto";
      }
      if (pad) set(node, "paddingBottom", `calc(${style.paddingBottom} + ${room}px)`);
      else if (!moved.some((parent) => parent.contains(node))) {
        moved.push(node);
        set(node, "translate", `0 -${room}px`);
      }
    }
  }
  function giveBack() {
    while (undo.length) undo.pop()();
    moved.length = 0;
    done.clear();
  }

  // 画面の下に1行。
  function showBar() {
    if (bar || dismissed) return;
    bar = document.createElement("div");
    bar.id = "app-update";
    bar.innerHTML = `<style>
#app-update{position:fixed;left:0;right:0;bottom:0;z-index:1190;display:flex;align-items:center;gap:4px;box-sizing:border-box;min-height:calc(48px + env(safe-area-inset-bottom,0px));padding:0 max(4px,env(safe-area-inset-right,0px)) env(safe-area-inset-bottom,0px) max(14px,env(safe-area-inset-left,0px));background:#0a1016;border-top:1px solid var(--accent-glass,#7df0d4);color:#e8f2f4;font:14px/1.4 system-ui,-apple-system,"Hiragino Sans","Yu Gothic UI",sans-serif;letter-spacing:0;white-space:nowrap}
#app-update span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
#app-update button{flex:none;width:auto;min-width:44px;min-height:44px;margin:0;padding:0 10px;border:0;border-radius:0;background:none;box-shadow:none;color:var(--accent-glass,#7df0d4);font:inherit;letter-spacing:0;text-transform:none;cursor:pointer}
#app-update .app-update-go{font-weight:700}#app-update button:focus-visible{outline:2px solid;outline-offset:-4px}
@media (max-width:359px){#app-update{font-size:12px}#app-update button{padding:0 6px}}
</style><span>新しい版があります</span><button type="button" class="app-update-go" title="再生や録音を止めて、新しい版で開き直します">音を止めて切り替える</button><button type="button" class="app-update-later" aria-label="あとで">×</button>`;
    document.body.append(bar);
    const [go, later] = bar.querySelectorAll("button");
    makeRoom([document.body]);
    // 後から足された部品（後で届く演奏の面、音の失敗の知らせなど）と、向きの変更にも合わせる。
    let width = window.innerWidth, timer = null, added = [];
    const again = () => {
      timer = null;
      if (window.innerWidth !== width) { width = window.innerWidth; giveBack(); added = [document.body]; }
      makeRoom(added.filter((node) => node.isConnected));
      added = [];
    };
    const refit = () => { timer ??= setTimeout(again, 200); };
    const watcher = new MutationObserver((records) => {
      const nodes = records.flatMap((record) => [...record.addedNodes]).filter((node) => node.nodeType === 1);
      if (nodes.length) { added.push(...nodes); refit(); }
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", refit);
    spoken.textContent = "新しい版があります。画面の下のボタンで切り替えられます。";
    go.addEventListener("click", () => reopen(go));
    later.addEventListener("click", () => {
      dismissed = true;
      watcher.disconnect();
      window.removeEventListener("resize", refit);
      clearTimeout(timer);
      giveBack();
      bar.remove();
      bar = null;
      spoken.textContent = "";
    });
  }

  const notice = async (worker) => { if (await pageIsCurrent(worker) === false) showBar(); };

  // 取り込みの終わりを待つ。欠けて見送られた時は失敗にする。
  const installed = (worker) => new Promise((resolve, reject) => {
    if (!worker) { resolve(); return; }
    let timer;
    const look = () => {
      const done = worker.state === "activated" || (worker.state === "installed" && registration.waiting === worker);
      if (!done && worker.state !== "redundant") return;
      clearTimeout(timer);
      worker.removeEventListener("statechange", look);
      if (done) resolve(); else reject(new Error("install failed"));
    };
    worker.addEventListener("statechange", look);
    timer = setTimeout(() => { worker.removeEventListener("statechange", look); reject(new Error("install timed out")); }, 20000);
    look();
  });

  async function checkNow() {
    check.disabled = true;
    say("更新を確認中…");
    try {
      await registration.update();
      await installed(registration.installing);
      const current = await pageIsCurrent(registration.waiting || registration.active);
      if (current === null) throw new Error("no answer");
      if (!current) {
        dismissed = false;
        say("新しい版があります。切り替えると再生・録音は止まります。");
        showBar();
      } else say("いまが最新です。");
    } catch (error) {
      say("更新を確認できませんでした。通信を確認してもう一度お試しください。");
      console.warn("[Music Stack] update check failed:", error);
    } finally { check.disabled = false; }
  }

  window.addEventListener("load", async () => {
    // 読み上げ用。空の枠を先に置き、案内が出た時に文字を入れる。
    spoken = document.createElement("p");
    spoken.setAttribute("role", "status");
    spoken.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%)";
    document.body.append(spoken);
    try { registration = await serviceWorker.register("sw.js"); }
    catch (error) {
      console.warn("[Music Stack] sw register failed:", error);
      if (check) {
        check.hidden = false;
        check.textContent = "再読み込み";
        check.addEventListener("click", () => window.location.reload());
      }
      say("更新確認を使えません。再読み込みすると再生・録音は停止します。");
      return;
    }
    if (check) { check.hidden = false; check.addEventListener("click", checkNow); }
    serviceWorker.addEventListener("controllerchange", () => notice(serviceWorker.controller));
    window.addEventListener("pageshow", (event) => { if (event.persisted) notice(serviceWorker.controller); });
    notice(registration.waiting || serviceWorker.controller);
    registration.update().catch(() => {});
  });
})();
