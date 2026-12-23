// Browser smoke test — no packages. Drives a headless Edge / Chrome over the DevTools protocol (Node's
// built-in WebSocket + fetch) against a running Vite dev server, in a throwaway profile, so it never
// touches your own project data.
//
// Checks: empty state · import of two generated clips · Story Flow nodes + choice edge · Choice Design
// Studio · branching Preview shows the choice · 1080p MP4 export · project + media survive a reload ·
// clean console.
//
// Usage:  npm run dev   (in another terminal)
//         npm run test:smoke [-- http://localhost:5173/]
// Env:    BROWSER=<path to msedge.exe / chrome.exe>  (otherwise the usual install paths are tried)
// Needs the dev server (it imports /src modules and /@id/mp4-muxer), not `vite preview`.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173/';
const candidates = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/microsoft-edge',
].filter(Boolean);
const browserPath = candidates.find((p) => existsSync(p));
if (!browserPath) {
  console.error('No Edge / Chrome found. Set BROWSER to its executable.');
  process.exit(2);
}
try {
  await fetch(url);
} catch {
  console.error(`Nothing answers at ${url}. Start the dev server first: npm run dev`);
  process.exit(2);
}

const profile = mkdtempSync(join(tmpdir(), 'is-smoke-'));
const port = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1600,1000', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
const finish = async (code) => {
  try { ws?.close(); } catch {}
  browser.kill();
  await sleep(800);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
  process.exit(code);
};
let targets; for (let i = 0; i < 75; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(200); } }
if (!targets) { console.error('The browser did not open its DevTools port.'); await finish(2); }
ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const logs = [];
ws.onmessage = (m) => { const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 300));
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) logs.push(msg.params.type + ' ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const results = [];
const check = async (label, fn, ...a) => {
  const res = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, timeout: 600000 });
  const out = res.result?.exceptionDetails ? { pass: false, error: res.result.exceptionDetails.exception?.description?.slice(0, 400) } : res.result.result.value;
  results.push({ label, ...out }); console.log((out.pass ? 'PASS ' : 'FAIL ') + label + ' ' + JSON.stringify(out));
};
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url }); await sleep(3500);

await check('empty state', () => {
  const b = [...document.querySelectorAll('button')].filter((x) => /^(Preview|Export)$/.test(x.innerText.trim()));
  const empty = document.body.innerText.includes('Add a clip to get started');
  return { pass: empty && b.length === 2 && b.every((x) => x.disabled), empty, disabledButtons: b.filter((x) => x.disabled).length };
});

await check('import 2 synthetic clips', async () => {
  const { Muxer, ArrayBufferTarget } = await import('/@id/mp4-muxer');
  const files = [];
  for (let i = 0; i < 2; i++) {
    const target = new ArrayBufferTarget(); const w = 1280, h = 720, secs = 5;
    const muxer = new Muxer({ target, fastStart: 'in-memory', video: { codec: 'avc', width: w, height: h, frameRate: 30 }, audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 } });
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { throw e; } });
    venc.configure({ codec: 'avc1.42001f', width: w, height: h, bitrate: 3e6, framerate: 30 });
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { throw e; } });
    aenc.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
    const cv = new OffscreenCanvas(w, h); const g = cv.getContext('2d');
    for (let f = 0; f < secs * 30; f++) { g.fillStyle = `hsl(${i * 150 + f},60%,35%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '64px sans-serif'; g.fillText(`Clip ${i + 1} · ${f}`, 80, 120);
      const vf = new VideoFrame(cv, { timestamp: Math.round((f * 1e6) / 30), duration: 33333 }); venc.encode(vf, { keyFrame: f % 60 === 0 }); vf.close(); }
    for (let s = 0; s < secs * 48000; s += 1024) { const len = Math.min(1024, secs * 48000 - s); const d = new Float32Array(len * 2);
      for (let k = 0; k < len; k++) d[k] = d[len + k] = 0.2 * Math.sin((2 * Math.PI * 330 * (s + k)) / 48000);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round((s * 1e6) / 48000), data: d }); aenc.encode(ad); ad.close(); }
    await venc.flush(); await aenc.flush(); muxer.finalize();
    files.push(new File([target.buffer], `smoke-${i + 1}.mp4`, { type: 'video/mp4' }));
  }
  const { importFiles } = await import('/src/lib/importer.ts');
  const { useProject } = await import('/src/store/project.ts');
  await importFiles(files);
  const s = useProject.getState();
  return { pass: s.clips.length === 2 && s.sequence.length === 2 && s.clips.every((c) => c.thumbnail.startsWith('data:image/')), clips: s.clips.length, items: s.sequence.length };
});

await check('Story Flow: nodes + choice edge', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const st = useProject.getState(); const [a, b] = st.clips;
  st.addChoice(a.id, b.id, 'Go next'); st.setTab('flow');
  const wait = async (sel, n) => { for (let i = 0; i < 60; i++) { if (document.querySelectorAll(sel).length >= n) return; await new Promise((r) => setTimeout(r, 100)); } };
  await wait('.react-flow__node', 2); await wait('.react-flow__edge', 1);
  const nodes = document.querySelectorAll('.react-flow__node').length, edges = document.querySelectorAll('.react-flow__edge').length;
  st.setTab('editor');
  return { pass: nodes === 2 && edges === 1, nodes, edges };
});

await check('Choice Design Studio opens with the choice', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const st = useProject.getState(); st.setActiveClip(st.clips[0].id);
  await new Promise((r) => setTimeout(r, 400));
  document.querySelector('[data-testid=design-choices]')?.click();
  let dlg; for (let i = 0; i < 50 && !(dlg = document.querySelector('[data-testid=choice-design]')); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 1200));
  const hasChoice = !!dlg && dlg.innerText.includes('Go next');
  const cats = dlg ? ['Design', 'Text', 'Style', 'Layout', 'Animation', 'Behavior', 'Scene'].filter((c) => dlg.innerText.includes(c)).length : 0;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const { useMedia } = await import('/src/store/media.ts'); useMedia.getState().setChoiceDesignClip(null);
  await new Promise((r) => setTimeout(r, 500));
  return { pass: !!dlg && hasChoice && cats === 7, opened: !!dlg, hasChoice, categories: cats, closed: !document.querySelector('[data-testid=choice-design]') };
});

await check('branching Preview shows the choice at the end of scene 1', async () => {
  const { useMedia } = await import('/src/store/media.ts');
  useMedia.getState().setPreviewOpen(true);
  let seen = false; for (let i = 0; i < 90 && !seen; i++) { await new Promise((r) => setTimeout(r, 100));
    seen = [...document.querySelectorAll('button')].some((b) => b.innerText.includes('Go next') && b.offsetParent !== null && !b.closest('[data-testid=choice-design]')); }
  useMedia.getState().setPreviewOpen(false); await new Promise((r) => setTimeout(r, 400));
  return { pass: seen, choiceVisible: seen };
});

await check('export 10 s 1080p MP4', async () => {
  const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
  const { buildLayout } = await import('/src/lib/sequence.ts'); const { exportMp4 } = await import('/src/lib/export/exporter.ts');
  const s = useProject.getState(); const layout = buildLayout(s.sequence, s.clips); const t = performance.now();
  const r = await exportMp4({ layout, overlays: s.overlays, aspect: s.aspectRatio, urls: useMedia.getState().urls, signal: new AbortController().signal, onProgress: () => {} });
  const v = document.createElement('video'); v.src = URL.createObjectURL(r.blob); await new Promise((res) => (v.onloadedmetadata = res));
  return { total: +layout.total.toFixed(3), pass: Math.abs(r.frames - Math.ceil(layout.total * 30)) <= 1 && Math.abs(v.duration - layout.total) < 0.1 && v.videoWidth === 1920 && r.audioCodec != null, frames: r.frames, playableDuration: +v.duration.toFixed(2),
    size: `${v.videoWidth}x${v.videoHeight}`, codec: r.videoCodec, audio: r.audioCodec, mb: +(r.blob.size / 1048576).toFixed(2), ms: Math.round(performance.now() - t) };
});

await send('Page.reload'); await sleep(4000);
await check('reload: project and media come back', async () => {
  const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
  for (let i = 0; i < 100 && Object.keys(useMedia.getState().urls).length < useProject.getState().clips.length; i++) await new Promise((r) => setTimeout(r, 100));
  const s = useProject.getState(); const online = Object.keys(useMedia.getState().urls).length;
  return { pass: s.clips.length === 2 && s.sequence.length === 2 && s.clips[0].choices.length === 1 && online === 2, clips: s.clips.length, items: s.sequence.length, choices: s.clips[0]?.choices.length, onlineMedia: online };
});

const errs = logs.filter((l) => !/DevTools|Download the React DevTools/.test(l));
results.push({ label: 'console clean', pass: errs.length === 0 }); console.log((errs.length ? 'FAIL' : 'PASS') + ' console clean ' + JSON.stringify(errs.slice(0, 10)));
console.log(`\nRESULT ${results.filter((r) => r.pass).length}/${results.length} passed`);
await finish(results.every((r) => r.pass) ? 0 : 1);
