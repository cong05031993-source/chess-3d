// aiWorker.js
// Chạy bộ óc của máy ở một luồng riêng để giao diện 3D không bị đơ khi máy suy nghĩ.
import { chooseMove } from './aiEngine.js?v=4';

self.onmessage = (e) => {
  const { id, ...job } = e.data;
  let res = null;
  try {
    res = chooseMove(job);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
    return;
  }
  self.postMessage({ id, ...(res || { none: true }) });
};
