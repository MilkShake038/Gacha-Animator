// EXPORTER: records the animation with canvas.captureStream() + MediaRecorder, or saves project JSON.
import { S, stage, getPose } from './state.js';
import { drawScene } from './canvas-animator.js';

export function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const saveProjectJSON = () =>
  downloadBlob(new Blob([JSON.stringify(S.project)], { type: 'application/json' }), (S.project.name || 'rig') + '.json');

/** Record `seconds` of playback (timeline loops if the clip is longer). Resolves when the file is saved. */
export function recordWebM(seconds, onStatus, onProgress) {
  return new Promise((resolve, reject) => {
    if (!window.MediaRecorder) return reject(new Error('This browser cannot record video. Try Chrome, Edge or Firefox.'));
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) return reject(new Error('WebM recording is not supported here. Use the JSON backup instead.'));
    const cv = document.createElement('canvas'); cv.width = stage.w; cv.height = stage.h;   // clean offscreen canvas
    const c = cv.getContext('2d'), rec = new MediaRecorder(cv.captureStream(S.project.fps), { mimeType: mime }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => { downloadBlob(new Blob(chunks, { type: 'video/webm' }), (S.project.name || 'clip') + '.webm'); onStatus('Done! Your WebM was downloaded.'); resolve(); };
    rec.onerror = e => reject(e.error || new Error('Recording failed.'));
    onStatus(`Recording as ${mime}…`); rec.start();
    const t0 = performance.now();
    (function frame(now) {
      const el = (now - t0) / 1000;
      drawScene(c, el % S.project.duration);              // no grid/onion in exports
      onProgress(Math.min(1, el / seconds));
      if (el < seconds) requestAnimationFrame(frame); else rec.stop();
    })(t0);
  });
}
