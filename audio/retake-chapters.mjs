// A normal, playable MP3 with UTF-8 CHAP titles. Read only the short ID3v2.4
// header, never URLs, artwork or arbitrary application data from the file.
function check(ok) {
  if (!ok) throw new Error("曲順を読めません。試聴ガイドのチャプター付きMP3を選んでください。");
}
const headerLimit = 1024 * 1024;
const albumLimit = 128 * 1024 * 1024;
export async function readChapters(file) {
  check(file instanceof Blob && file.size > 20 && file.size <= albumLimit);
  const bytes = new Uint8Array(await file.slice(0, headerLimit + 10).arrayBuffer());
  const view = new DataView(bytes.buffer);
  const ascii = (at, n) => String.fromCharCode(...bytes.subarray(at,at+n));
  function size(at) {
    let n = 0;
    for (let i = at; i < at + 4; i++) {
      check(bytes[i] < 128);
      n = n * 128 + bytes[i];
    }
    return n;
  }
  check(ascii(0,3) === "ID3" && bytes[3] === 4 && bytes[5] === 0);
  const end = 10 + size(6);
  check(end < file.size && end <= bytes.length);
  function frames(start, limit, visit) {
    let count = 0;
    for (let i = start; i < limit && bytes[i];) {
      check(i + 10 <= limit && ++count <= 256);
      const stop = i + 10 + size(i + 4);
      check(stop > i + 10 && stop <= limit && bytes[i + 9] === 0);
      visit(ascii(i,4), i + 10, stop);
      i = stop;
    }
  }
  const tracks = [];
  const decoder = new TextDecoder("utf-8", { fatal: true });
  frames(10, end, (type, from, to) => {
    if (type !== "CHAP") return;
    const id = bytes.subarray(from, Math.min(to, from + 100)).indexOf(0);
    const pos = from + id + 1;
    check(id > 0 && pos + 16 < to && tracks.length < 60);
    const start = view.getUint32(pos) / 1000;
    const finish = view.getUint32(pos + 4) / 1000;
    check(finish - start >= 1 && finish <= 4 * 3600);
    let title, group;
    frames(pos + 16, to, (key, a, b) => {
      if (key !== "TIT2" && key !== "TALB") return;
      check(bytes[a] === 3 && b-a < 512);
      const text = decoder.decode(bytes.subarray(a + 1,b)).replace(/\0+$/, "").trim();
      check(text.length > 0 && text.length <= 100 && !/[\u0000-\u001f\u007f]/.test(text));
      if (key === "TIT2") { check(!title); title = text; }
      else { check(!group); group = text; }
    });
    check(title);
    tracks.push({ start, finish, title, group });
  });
  tracks.sort((a,b) => a.start - b.start);
  check(tracks.length >= 2 && tracks[0].start === 0);
  tracks.forEach((song, i) => {
    if (i) check(Math.abs(song.start - tracks[i - 1].finish) < 0.01);
    song.track = String(i+1).padStart(2, "0");
    song.duration = song.finish - song.start;
  });
  return tracks;
}

// A single slot. Replace the previous copy only after the new file validates.
// ArrayBuffer also works in WebKit versions with limited Blob storage support.
export function localAlbum(operation, data) {
  const chunk = 4 * 1024 * 1024;
  return new Promise((resolve,reject) => {
    check(["read","write","remove"].includes(operation));
    if (operation === "write") check(data instanceof ArrayBuffer && data.byteLength <= albumLimit && data.byteLength > 0);
    const request = indexedDB.open("band-room-retakes", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("albums");
    let blocked = false;
    request.onblocked = request.onerror = () => {
      blocked = true;
      reject(new Error("端末の保存を利用できません。"));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      let tx;
      try {
        tx = db.transaction("albums", operation === "read" ? "readonly" : "readwrite");
        const store = tx.objectStore("albums");
        // Small, ordered records avoid WebKit's per-value size limit. The
        // previous album remains intact if any write fails (including quota).
        let task;
        if (operation === "read") task = store.getAll();
        else {
          store.clear();
          if (operation === "write") {
            for (let i = 0; i < data.byteLength; i += chunk) store.put(data.slice(i,i+chunk),i);
          }
        }
        tx.oncomplete = () => {
          const chunks = task?.result;
          resolve(chunks?.length ? new Blob(chunks,{type:"audio/mpeg"}) : null);
        };
        tx.onabort = () => reject(tx.error);
      } catch (error) { if (tx) tx.abort(); reject(error); }
      finally { db.close(); }
    };
  });
}

export async function verifyDuration(file, expected) {
  const media = document.createElement("audio");
  const source = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      const fail = () => reject(new Error("この音源を開けません。保存したMP3を確認してください。"));
      const timer = setTimeout(fail, 12000);
      media.onloadedmetadata = () => {
        clearTimeout(timer);
        if (Math.abs(media.duration - expected) < 0.5) resolve();
        else fail();
      };
      media.onerror = () => { clearTimeout(timer); fail(); };
      media.preload = "metadata";
      media.src = source;
    });
  } finally {
    media.onerror = media.onloadedmetadata = null;
    media.removeAttribute("src");
    media.load();
    URL.revokeObjectURL(source);
  }
}
