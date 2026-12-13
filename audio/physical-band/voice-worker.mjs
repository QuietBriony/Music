import { createVoiceModel, BLOCK, OVERLAP } from "./voice-model.mjs?v=1";

// Request only one block at a time. Both the FFT history and the oscillator
// tracks stay inside this worker until it finishes or the listener cancels.
let model, total = 0, offset = 0;
self.onmessage = ({ data }) => {
  try {
    if (!model) {
      total = data.length;
      model = createVoiceModel(total);
      self.postMessage({ read: Math.min(total, BLOCK + OVERLAP) });
      return;
    }
    const result = model.next(data);
    offset += result.samples.length;
    const read = Math.min(total - offset, BLOCK + OVERLAP);
    self.postMessage({ ...result, read }, [result.samples.buffer]);
  } catch {
    self.postMessage({ error: true });
  }
};
