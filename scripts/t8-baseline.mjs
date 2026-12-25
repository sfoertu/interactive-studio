// T-8 reference frames — Preview ↔ export parity, baseline measurement. No packages: drives a headless Edge /
// Chrome over the DevTools protocol (Node's built-in WebSocket + fetch) against a running Vite dev server, in a
// throwaway profile, so it never touches your own project data.
//
// A fixed test project (two detailed generated clips, 5 s each: zoomIn + Cinematic colour on the first, a 1 s
// crossfade, bloom (WebGL) on the second, one title overlay) is exported with the app's own exportMp4. At 5 fixed
// frames the monitor (screenshot of the editor frame) is compared with the frame decoded from the MP4: PSNR in dB
// over RGB, the monitor's 8 px rounded corners left out. Both sides are sampled half a frame into the frame
// (f / 30 + 1/60), so each decoder lands on the same source frame.
//
// Diagnostics printed with the result:
//   repeats  — export frames identical to the one before (stale / repeated source frames)
//   boundary — source frames where a seek to exactly f / 30 (what the exporter does) returns another frame than
//              f / 30 + half a frame; byFmod3 groups them by f mod 3 (timestamps rounded up to the µs land on f mod 3 = 2)
//   scan     — PSNR of export frames k = −3 … +3 away from each point (shows a timing offset)
//   psnrY    — luma-only PSNR (BT.709 weights): a drop in psnr but not psnrY is colour (e.g. 4:2:0 chroma subsampling)
//   psnrLow  — PSNR of both frames averaged down to a quarter of the size: structure parity with grain / noise averaged out
//   source   — control: the source clip decoded with the same method vs. the monitor at the plain end point
//              (shows the method's own floor)
//
// Baseline mode: no threshold, exit code 0 when the measurement ran. Results and record in
// docs/Motion_Ilk_10_Animasyon_Plani.md §6.1.
//
// Usage:  npm run dev   (in another terminal)
//         node scripts/t8-baseline.mjs [http://localhost:5173/] [output folder]
// Output: baseline.json + <frame>-monitor.png / <frame>-export.png in the output folder
//         (default: a new folder in the system temp directory — never inside the repository).
// Env:    BROWSER=<path to msedge.exe / chrome.exe>  (otherwise the usual install paths are tried)
//         T8_CASE=vintage — the second clip gets Vintage Film (WebGL, own grain) instead of bloom
//         T8_CASE=grain   — the second clip gets Film Grain (CSS / canvas overlay) instead of bloom
//         T8_CASE=chroma  — the title is saturated red (#FF1744) and larger (saturated-chroma text over the picture)
//         T8_CASE=leaktex — the second clip gets a pack-02 Texture: light leak, screen blend + edge fade
//         T8_CASE=graintex — the second clip gets a pack-02 Texture: film-grain plate, overlay blend
//         T8_FX_PARAMS='{"motionDirection":6,"motionSpeed":2}' — overrides the second clip's effect settings
//         (default: the canonical project above; the 5 points stay at the same frames in every case)
// Needs the dev server (it imports /src modules and /@id/mp4-muxer), not `vite preview`. Run it on a freshly
// started dev server: after hot-module updates the page may load other module instances than the script imports.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] ?? 'http://localhost:5173/';
const testCase = process.env.T8_CASE ?? 'base';
const fxParams = process.env.T8_FX_PARAMS ? JSON.parse(process.env.T8_FX_PARAMS) : {};
const TEXTURE_CASES = { leaktex: 'pack-02/fx-light-leaks-05-dual-amber', graintex: 'pack-02/fx-film-grain-02-16mm-coarse' };
if (!['base', 'vintage', 'grain', 'chroma', ...Object.keys(TEXTURE_CASES)].includes(testCase)) { console.error(`Unknown T8_CASE: ${testCase} (base, vintage, grain, chroma, leaktex or graintex)`); process.exit(2); }
const outDir = process.argv[3] ?? mkdtempSync(join(tmpdir(), 'is-t8-out-'));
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
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'is-t8-'));
const port = 9900 + Math.floor(Math.random() * 80);
const browser = spawn(browserPath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--no-default-browser-check', '--window-size=1600,1000', '--force-device-scale-factor=1', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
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
const ev = async (fn, ...a) => {
  const res = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, timeout: 600000 });
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description?.slice(0, 600));
  return res.result.result.value;
};

try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url }); await sleep(3500);

  // 1. The fixed test project.
  const setup = await ev(async ([testCase, textureAsset, fxParams]) => {
    const { useLibrary } = await import('/src/store/library.ts');
    for (let i = 0; i < 100 && !useLibrary.getState().ready; i++) await new Promise((r) => setTimeout(r, 100));
    if (!useLibrary.getState().ready) throw new Error('The project library did not start (restart the dev server and try again).');
    const { Muxer, ArrayBufferTarget } = await import('/@id/mp4-muxer');
    const files = [];
    for (let i = 0; i < 2; i++) {
      const target = new ArrayBufferTarget(); const w = 1280, h = 720, secs = 5;
      const muxer = new Muxer({ target, fastStart: 'in-memory', video: { codec: 'avc', width: w, height: h, frameRate: 30 } });
      const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { throw e; } });
      venc.configure({ codec: 'avc1.640028', width: w, height: h, bitrate: 8e6, framerate: 30 });
      const cv = new OffscreenCanvas(w, h); const g = cv.getContext('2d');
      for (let f = 0; f < secs * 30; f++) {
        const gr = g.createLinearGradient(0, 0, w, h);
        gr.addColorStop(0, `hsl(${i * 140 + 200},55%,30%)`); gr.addColorStop(1, `hsl(${i * 140 + 20},65%,55%)`);
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 2;
        for (let x = 0; x < w; x += 80) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 0; y < h; y += 80) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(200 + f * 6, 360 + 120 * Math.sin(f / 15), 70, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.fillText(`Shot ${i + 1} · ${String(f).padStart(3, '0')}`, 80, 140);
        g.fillStyle = '#111'; g.fillRect(900, 480, 300, 160); g.fillStyle = '#3b82f6'; g.fillRect(920, 500, 120, 120);
        const vf = new VideoFrame(cv, { timestamp: Math.round((f * 1e6) / 30), duration: 33333 }); venc.encode(vf, { keyFrame: f % 30 === 0 }); vf.close();
      }
      await venc.flush(); muxer.finalize();
      files.push(new File([target.buffer], `t8-shot-${i + 1}.mp4`, { type: 'video/mp4' }));
    }
    const { importFiles } = await import('/src/lib/importer.ts');
    const { useProject } = await import('/src/store/project.ts');
    const { FX_LIBRARY } = await import('/src/lib/fx.ts');
    await importFiles(files);
    const defaults = (k) => ({ ...Object.fromEntries(FX_LIBRARY[k].params.map((p) => [p.key, p.default])), ...fxParams });
    const s = useProject.getState(); const [a, b] = s.sequence;
    if (!a || !b) throw new Error('The test clips did not reach the timeline.');
    useProject.setState({
      aspectRatio: '16:9',
      sequence: [
        { ...a, effects: { brightness: 0.92, contrast: 1.2, saturation: 0.75 }, fx: [{ id: 'fx-zoom', kind: 'zoomIn', start: 0, duration: 4.5, intensity: 1, params: defaults('zoomIn') }] },
        { ...b, transition: { fromItemId: a.id, duration: 1, kind: 'crossfade' }, fx: testCase === 'vintage' ? [{ id: 'fx-vintage', kind: 'vintageFilm', start: 1.5, duration: 2.5, intensity: 1, params: defaults('vintageFilm') }]
          : testCase === 'grain' ? [{ id: 'fx-grain', kind: 'grain', start: 1.5, duration: 2.5, intensity: 1, params: defaults('grain') }]
          : textureAsset ? [{ id: 'fx-texture', kind: 'texture', start: 1.5, duration: 2.5, intensity: 1, params: defaults('texture'), asset: textureAsset }]
          : [{ id: 'fx-bloom', kind: 'bloom', start: 1.5, duration: 2.5, intensity: 1, params: defaults('bloom') }] },
      ],
      overlays: [testCase === 'chroma'
        ? { id: 'ov-title', kind: 'title', start: 0.5, end: 9, text: 'Reference frame', size: 12, color: '#FF1744', x: 50, y: 60 }
        : { id: 'ov-title', kind: 'title', start: 0.5, end: 7, text: 'Reference frame', size: 8, color: '#FFFFFF', x: 50, y: 82 }],
      selectedItemId: null,
    });
    if (textureAsset) {
      // The pack manifest and image, decoded before the monitor is captured (the export awaits them itself).
      const { loadTextureImages, textureMeta } = await import('/src/lib/texturePack.ts');
      await loadTextureImages([textureAsset]);
      if (!textureMeta(textureAsset)) throw new Error(`Texture ${textureAsset} is not in the pack manifest (public/fx/pack-02).`);
    }
    const { buildLayout } = await import('/src/lib/sequence.ts');
    const st = useProject.getState(); const layout = buildLayout(st.sequence, st.clips);
    return { case: testCase, total: layout.total, items: layout.items.map((i) => ({ start: +i.start.toFixed(3), end: +i.end.toFixed(3) })), transition: !!st.sequence[1].transition };
  }, [testCase, TEXTURE_CASES[testCase] ?? null, fxParams]);
  console.log('setup', JSON.stringify(setup));

  // 2. Export with the app's exporter (same call as the smoke test); keep the MP4 for decoding.
  const exp = await ev(async () => {
    const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
    const { buildLayout } = await import('/src/lib/sequence.ts'); const { exportMp4 } = await import('/src/lib/export/exporter.ts');
    const s = useProject.getState(); const layout = buildLayout(s.sequence, s.clips); const t = performance.now();
    const r = await exportMp4({ layout, overlays: s.overlays, aspect: s.aspectRatio, urls: useMedia.getState().urls, signal: new AbortController().signal, onProgress: () => {} });
    const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(r.blob); await new Promise((res) => (v.onloadeddata = res));
    window.__t8 = { v };
    return { frames: r.frames, codec: r.videoCodec, size: `${v.videoWidth}x${v.videoHeight}`, mb: +(r.blob.size / 1048576).toFixed(2), ms: Math.round(performance.now() - t) };
  });
  console.log('export', JSON.stringify(exp));

  // 3. Diagnostic: export frames identical to the one before.
  const repeats = await ev(async (n) => {
    const v = window.__t8.v; const c = document.createElement('canvas'); c.width = 192; c.height = 108; const g = c.getContext('2d', { willReadFrequently: true });
    let prev = null; const same = [];
    for (let f = 0; f < n; f++) { v.currentTime = f / 30 + 1 / 60; await new Promise((r) => (v.onseeked = r)); g.drawImage(v, 0, 0, 192, 108);
      const d = g.getImageData(0, 0, 192, 108).data;
      if (prev) { let e = 0; for (let i = 0; i < d.length; i += 4) e += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]); if (e / (d.length / 2) < 0.2) same.push(f); }
      prev = d; }
    return { repeated: same.length, of: n, frames: same };
  }, exp.frames);
  console.log('repeats', JSON.stringify(repeats));

  // 4. Diagnostic: a seek to exactly f / 30 vs. f / 30 + half a frame on the second source clip.
  const boundary = await ev(async () => {
    const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
    const st = useProject.getState(); const sv = document.createElement('video'); sv.muted = true; sv.src = useMedia.getState().urls[st.sequence[1].clipId];
    await new Promise((r) => (sv.onloadeddata = r));
    const c = document.createElement('canvas'); c.width = 192; c.height = 108; const g = c.getContext('2d', { willReadFrequently: true });
    const grab = async (t) => { sv.currentTime = t; await new Promise((r) => (sv.onseeked = r)); g.drawImage(sv, 0, 0, 192, 108); return g.getImageData(0, 0, 192, 108).data; };
    const differs = [];
    for (let f = 1; f < 60; f++) { const a = await grab(f / 30), b = await grab(f / 30 + 1 / 60); let e = 0; for (let i = 0; i < a.length; i += 4) e += Math.abs(a[i] - b[i]); if (e / (a.length / 4) > 0.5) differs.push(f); }
    return { checked: 59, wrongFrameAtBoundary: differs.length, byFmod3: [0, 1, 2].map((k) => differs.filter((f) => f % 3 === k).length), frames: differs };
  });
  console.log('boundary', JSON.stringify(boundary));

  // 5. Five reference frames: start + title, camera effect mid, crossfade mid, WebGL bloom mid, plain end.
  const total = setup.total;
  const endFrame = Math.floor(total * 30) - 10;
  const points = [
    { name: 'zoom start + title', f: 15 },
    { name: 'zoom mid + colour', f: 75 },
    { name: 'crossfade mid', f: Math.round((setup.items[1].start + 0.5) * 30) },
    { name: { vintage: 'vintage film mid (WebGL)', grain: 'film grain mid', leaktex: 'texture leak mid (screen + edge fade)', graintex: 'texture grain mid (overlay)' }[testCase] ?? 'bloom mid (WebGL)', f: Math.round((setup.items[1].start + 2.75) * 30) },
    { name: 'plain end', f: endFrame, srcLocal: endFrame / 30 + 1 / 60 - setup.items[1].start },
  ];
  const results = [];
  for (const p of points) {
    const t = p.f / 30 + 1 / 60;
    const rect = await ev(async (t) => {
      const { player } = await import('/src/store/player.ts');
      player.pause(); player.seek(t);
      await new Promise((r) => setTimeout(r, 600));
      for (let i = 0; i < 50 && player.els.some((e) => e.seeking); i++) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 900)); // GL canvas + overlays settle
      const r = (document.querySelector('[data-testid=overlay-layer]') ?? document.querySelector('video').closest('.rounded-lg')).getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }, t);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: 1 } });
    const png = shot.result.data;
    const m = await ev(async (png, t, w, h, srcLocal) => {
      const M = 8; // the monitor's 8 px rounded corners / ring are left out
      const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
      const grab = (src) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); return c; };
      const ref = grab(img).getContext('2d').getImageData(0, 0, w, h).data;
      const db = (mse) => (mse === 0 ? 99 : +(10 * Math.log10((255 * 255) / mse)).toFixed(2));
      const compare = (c) => { const d = c.getContext('2d').getImageData(0, 0, w, h).data; let se = 0, ae = 0, n = 0, sy = 0;
        for (let y = M; y < h - M; y++) for (let x = M; x < w - M; x++) { const i = (y * w + x) * 4;
          for (let k = 0; k < 3; k++) { const e = ref[i + k] - d[i + k]; se += e * e; ae += Math.abs(e); n++; }
          const ey = 0.2126 * (ref[i] - d[i]) + 0.7152 * (ref[i + 1] - d[i + 1]) + 0.0722 * (ref[i + 2] - d[i + 2]); sy += ey * ey; }
        return { psnr: db(se / n), psnrY: db(sy / (n / 3)), meanAbs: +(ae / n).toFixed(2) }; };
      // Structure only: both frames averaged down to a quarter of the size (grain and codec noise mostly cancel out).
      const quarter = (src) => { const q = document.createElement('canvas'); q.width = Math.round(w / 4); q.height = Math.round(h / 4); const g = q.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, q.width, q.height); return g.getImageData(0, 0, q.width, q.height).data; };
      const low = (a, b) => { let se = 0, n = 0; for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) { const e = a[i + k] - b[i + k]; se += e * e; n++; } return db(se / n); };
      const v = window.__t8.v; v.currentTime = t; await new Promise((r) => (v.onseeked = r));
      const frame = grab(v); const main = { ...compare(frame), psnrLow: low(quarter(grab(img)), quarter(frame)) }; const exportPng = frame.toDataURL('image/png').split(',')[1];
      const scan = {};
      for (let k = -3; k <= 3; k++) { v.currentTime = t + k / 30; await new Promise((r) => (v.onseeked = r)); scan[k] = compare(grab(v)).psnr; }
      let source = null;
      if (srcLocal != null) {
        const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
        const st = useProject.getState(); const sv = document.createElement('video'); sv.muted = true; sv.src = useMedia.getState().urls[st.sequence[1].clipId];
        await new Promise((r) => (sv.onloadeddata = r)); source = {};
        for (let k = -2; k <= 2; k++) { sv.currentTime = srcLocal + k / 30; await new Promise((r) => (sv.onseeked = r)); source[k] = compare(grab(sv)).psnr; }
      }
      return { ...main, exportPng, scan, source };
    }, png, t, rect.w, rect.h, p.srcLocal ?? null);
    writeFileSync(join(outDir, `${p.f}-monitor.png`), Buffer.from(png, 'base64'));
    writeFileSync(join(outDir, `${p.f}-export.png`), Buffer.from(m.exportPng, 'base64'));
    const row = { point: p.name, frame: p.f, time: +(p.f / 30).toFixed(3), size: `${rect.w}x${rect.h}`, psnr: m.psnr, psnrY: m.psnrY, psnrLow: m.psnrLow, meanAbs: m.meanAbs, scan: m.scan, source: m.source };
    results.push(row); console.log('frame', JSON.stringify(row));
  }
  const avg = +(results.reduce((s, r) => s + r.psnr, 0) / results.length).toFixed(2);
  const summary = { minPsnr: Math.min(...results.map((r) => r.psnr)), avgPsnr: avg, console: logs };
  console.log('summary', JSON.stringify(summary));
  writeFileSync(join(outDir, 'baseline.json'), JSON.stringify({ url, setup, export: exp, repeats, boundary, results, summary }, null, 1));
  console.log(`Output: ${outDir}`);
  await finish(0);
} catch (e) {
  console.error('T-8 measurement failed:', e.message);
  if (logs.length) console.error(logs.join('\n'));
  await finish(1);
}
