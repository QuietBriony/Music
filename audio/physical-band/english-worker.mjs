import { MAX_VOICE_BYTES, readSinger, countSyllables, singEnglish, singSong, balanceDiction } from "./english-singer.mjs?v=2";

// No storage or network I/O. The caller owns this worker and can discard the
// dictionary and all recording-derived information by terminating it.
let bank;
self.onmessage = async ({ data }) => {
  const { job, action, id, lyrics, file } = data;
  try {
    if (action === "open") {
      if (!(file instanceof Blob) || file.size > MAX_VOICE_BYTES) throw new Error();
      bank = readSinger(await file.text());
      self.postMessage({ job, regions: bank.info });
    } else if (action === "count") {
      self.postMessage({ job, counts: countSyllables(bank, id, lyrics) });
    } else if (action === "sing" || action === "whole") {
      const clip = action === "whole"
        ? singSong(bank, data.song, data.drafts)
        : singEnglish(bank, id, lyrics);
      balanceDiction(clip.samples);
      self.postMessage({ job, clip }, [clip.samples.buffer]);
    }
  } catch (error) {
    // Never forward a JSON parser message: it can contain the file contents.
    const message = action === "open" ? "歌い替え用のファイルを確認してください。" :
      error.message || "歌を作れませんでした。";
    self.postMessage({ job, error: message });
  }
};
