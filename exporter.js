// EXPORTER: records the animation (WebM / MP4 where the browser allows) or saves project JSON.
import { S, stage } from './state.js';
import { drawScene } from './canvas-animator.js';

export function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const saveProjectJSON = () =>
  downloadBlob(new Blob([JSON.stringify(S.project)], { type: 'application/json' }), (S.project.name || 'rig') + '.json');

// [mime type, label, file extension]; only the ones this browser supports are offered.
const FORMATS = [['video/webm;codecs=vp9', 'WebM (VP9)', 'webm'], ['video/webm;codecs=vp8', 'WebM (VP8)', 'webm'], ['video/mp4', 'MP4', 'mp4']];
export const supportedFormats = () => window.MediaRecorder ? FORMATS.filter(f => MediaRecorder.isTypeSupported(f[0])) : [];

// quality -> [video height in px, bits per second]
const QUALITY = { low: [480, 1.5e6], medium: [720, 5e6], high: [1080, 12e6] };

/** Record `seconds` of playback (the timeline loops if the clip is longer) and download the file. */
export function recordVideo({ seconds, mime, ext, quality }, onStatus, onProgress) {
  return new Promise((resolve, reject) => {
    const [h, bps] = QUALITY[quality] || QUALITY.medium, w = Math.round(h * stage.w / stage.h), k = h / stage.h;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d'), chunks = []; let rec;
    try { rec = new MediaRecorder(cv.captureStream(S.project.fps), { mimeType: mime, videoBitsPerSecond: bps }); }
    catch (e) { return reject(e); }
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      downloadBlob(new Blob(chunks, { type: mime.split(';')[0] }), `${S.project.name || 'clip'}.${ext}`);
      onStatus(`Done! Saved ${w}×${h} .${ext}`); resolve();
    };
    rec.onerror = e => reject(e.error || new Error('Recording failed.'));
    onStatus(`Recording ${w}×${h}…`); rec.start();
    const t0 = performance.now();
    (function frame(now) {
      const el = (now - t0) / 1000;
      c.setTransform(k, 0, 0, k, 0, 0);                  // scale the 960x540 stage up/down to the chosen size
      drawScene(c, el % S.project.duration);             // no grid/onion in exports
      onProgress(Math.min(1, el / seconds));
      if (el < seconds) requestAnimationFrame(frame); else rec.stop();
    })(t0);
  });
}
