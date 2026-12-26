// Browser smoke test — no packages. Drives a headless Edge / Chrome over the DevTools protocol (Node's
// built-in WebSocket + fetch) against a running Vite dev server, in a throwaway profile, so it never
// touches your own project data.
//
// Checks: a pre-library (localStorage) project is imported and its key left byte-for-byte · empty state ·
// import of two generated clips · Editor Story Flow button (link picker) · multi-link list 1–4 + renumbering · Link Settings popover · edge-grip trim under a crossfade · audio lanes (overlap, crossfade, move, trim, volume line, fades, playback) · Audio panel (toggle beside Story Flow, Import Audio, Detach, .wav downloads) · Trim Mode (no one-click cut, drag, Cancel, Apply) · Choice Design Studio · branching Preview
// shows the choice · 1080p MP4 export · project + media survive a reload (autosave) · Projects dialog ·
// duplicate / rename / open keep media links · recovery point restore · save-to-file view says videos are not
// included + project file round trip · a newer-version project is refused untouched · a second tab is
// read-only and can't overwrite · clean console.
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
const evaluate = async (sendFn, fn, a) => {
  const res = await sendFn('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, timeout: 600000 });
  return res.result?.exceptionDetails ? { pass: false, error: res.result.exceptionDetails.exception?.description?.slice(0, 400) } : res.result.result.value;
};
const record = (label, out) => { results.push({ label, ...out }); console.log((out.pass ? 'PASS ' : 'FAIL ') + label + ' ' + JSON.stringify(out)); };
const check = async (label, fn, ...a) => record(label, await evaluate(send, fn, a));
await send('Runtime.enable'); await send('Page.enable');

// A project saved by the pre-library build: written to localStorage on the app's origin before the app runs.
// A static asset (not index.html), so the app does not start before the old project is in place.
await send('Page.navigate', { url: new URL('/favicon.svg', url).href }); await sleep(1500);
const legacyRaw = (await evaluate(send, async () => {
  const { v8 } = await import('/src/test/legacyProjects.ts');
  const raw = JSON.stringify({ state: { ...v8(), title: 'Legacy story' }, version: 8 });
  localStorage.setItem('interactive-studio:project', raw);
  return raw;
}, []));
await send('Page.navigate', { url }); await sleep(3500);

await check('legacy localStorage project imported; key left byte-for-byte', async (raw) => {
  const { useProject } = await import('/src/store/project.ts');
  const { useLibrary, listLibrary, listRecoveryPoints, newProject } = await import('/src/store/library.ts');
  for (let i = 0; i < 100 && !useLibrary.getState().ready; i++) await new Promise((r) => setTimeout(r, 100));
  const s = useProject.getState(); const lib = useLibrary.getState();
  const projects = await listLibrary(); const snaps = await listRecoveryPoints();
  const imported = s.title === 'Legacy story' && s.clips.length === 2 && s.sequence.length === 2 && s.choiceDesign.font === 'inter';
  const keyUntouched = localStorage.getItem('interactive-studio:project') === raw;
  const recovery = snaps.some((p) => p.reason === 'Imported from browser storage' && p.payload === raw);
  const upgradePoint = snaps.some((p) => p.reason.startsWith('Before upgrade'));
  await newProject();
  const blank = useProject.getState().clips.length === 0 && (await listLibrary()).length === 2;
  return { pass: imported && keyUntouched && recovery && upgradePoint && lib.mode === 'idb' && blank && projects.length === 1, imported, keyUntouched, recovery, upgradePoint, mode: lib.mode, blank, title: s.title, clips: s.clips.length, points: snaps.map((p) => p.reason) };
}, legacyRaw);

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

await check('Editor Story Flow button: links clip 1 to clip 2 (never to itself, never twice)', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const st = useProject.getState(); const [a, b] = st.clips; st.setActiveClip(a.id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(300);
  // The header carries the Editor | Story Flow switch; the Editor (active at first) shows no levels at all.
  const mode = (m) => document.querySelector(`[data-testid=mode-${m}]`);
  const noFlowTab = mode('editor')?.getAttribute('aria-pressed') === 'true' && mode('story-flow')?.getAttribute('aria-pressed') === 'false' && !!document.querySelector('header [data-testid=mode-switch]');
  const closedFirst = !document.querySelector('[data-testid=link-strip]') && !document.querySelector('[data-testid=level-pill]') && !document.querySelector('[data-testid=editor-link-target]');
  mode('story-flow')?.click(); await sleep(300); // opens the branching workspace
  const panelOpened = !!document.querySelector('[data-testid=link-strip]') && mode('story-flow')?.getAttribute('aria-pressed') === 'true' && document.querySelectorAll('[data-testid=level-pill]').length > 0;
  document.querySelector('[data-testid=link-add-video]')?.click(); await sleep(200); // its Add Video opens the picker
  const opts = () => [...document.querySelectorAll('[data-testid=editor-link-option]')];
  const options = opts().map((o) => o.textContent.trim());
  const unnumbered = !opts()[0]?.dataset.number; // not linked yet: no number
  opts().find((o) => o.textContent.includes(b.name))?.click(); await sleep(300);
  const linkedMark = opts()[0]?.dataset.linked === 'true' && opts()[0]?.getAttribute('aria-disabled') === 'true' && opts()[0]?.dataset.number === '1';
  opts()[0]?.click(); await sleep(200); // already linked: no second link
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(200);
  const ch = useProject.getState().clips[0].choices;
  const summary = [...document.querySelectorAll('[data-testid=choices-summary] li')].map((li) => `${li.dataset.number}:${li.dataset.target}`).join(',');
  const thumbs = [...document.querySelectorAll('[data-testid=link-thumb][data-number]')].map((t) => [t.getAttribute('data-target'), t.getAttribute('data-number')]);
  mode('editor')?.click(); await sleep(300); // back to the clean Editor: only the clip's #ID and name, no levels
  const value = document.querySelector('[data-testid=editor-clip-name]')?.textContent.trim() ?? '';
  const label = !document.querySelector('[data-testid=level-pill]') && !document.querySelector('[data-testid=link-strip]') && !document.querySelector('[data-testid=level-totals]');
  mode('story-flow')?.click(); await sleep(300);
  return { pass: noFlowTab && options.length === 1 && options[0].includes(b.name) && unnumbered && !options.some((o) => o.includes(a.name)) && linkedMark && ch.length === 1 && ch[0].targetClipId === b.id && summary === `1:${b.id}` && value === `#01${a.name}` && label && closedFirst && panelOpened && thumbs.length === 1 && thumbs[0][0] === b.id && thumbs[0][1] === '1',
    noFlowTab, label, closedFirst, panelOpened, options, unnumbered, linkedMark, links: ch.length, summary, value, thumbs };
});

await check('multi-link: several links stack 1, 2, 3, 4, renumber after a removal, and Link to / Leads to / Inspector show the same numbers', async () => {
  const { useProject, MAX_CHOICES } = await import('/src/store/project.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = useProject.getState(); const a = st.clips[0]; const b = st.clips[1];
  // Three extra (offline) clips just for linking; removed again below, so later checks see the original project.
  const extra = ['x1', 'x2', 'x3'].map((n) => ({ ...st.clips[1], id: `smoke-${n}`, name: `Extra ${n}`, fileName: `${n}.mp4`, choices: [] }));
  for (const c of extra) useProject.getState().addClip(c);
  useProject.getState().setActiveClip(a.id); await sleep(300);
  const pick = async (id) => { document.querySelector('[data-testid=link-add-video]')?.click(); await sleep(150);
    const name = useProject.getState().clips.find((c) => c.id === id).name;
    [...document.querySelectorAll('[data-testid=editor-link-option]')].find((o) => o.textContent.includes(name))?.click(); await sleep(150);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(150); };
  for (const id of ['smoke-x3', 'smoke-x1', 'smoke-x2']) await pick(id);
  const list = () => [...document.querySelectorAll('[data-testid=link-thumb][data-number]')].map((t) => `${t.querySelector('[data-testid=link-thumb-number]').textContent}:${t.getAttribute('data-target')}`);
  const inspector = () => [...document.querySelectorAll('[data-testid=choices-summary] li')].map((li) => `${li.dataset.number}:${li.dataset.target}`);
  const menu = () => [...document.querySelectorAll('[data-testid=editor-link-option][data-number]')].map((o) => `${o.querySelector('[data-testid=link-badge]')?.textContent}:${o.dataset.target}`);
  const four = list();
  document.querySelector('[data-testid=link-add-video]')?.click(); await sleep(150);
  const fullNote = /of \d+ choices/.test(document.querySelector('[data-testid=editor-link-menu]')?.textContent ?? '');
  const menuFour = menu(); const inspFour = inspector();
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(150);
  document.querySelectorAll('[data-testid=link-thumb-unlink]')[1]?.click(); await sleep(300); // remove link 2 (x3)
  const three = list();
  document.querySelector('[data-testid=link-add-video]')?.click(); await sleep(150);
  const menuThree = menu(); const inspThree = inspector();
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(150);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  for (const c of extra) useProject.getState().removeClip(c.id);
  await sleep(300);
  const back = useProject.getState().clips[0].choices.map((c) => c.targetClipId);
  return { pass: JSON.stringify(four) === JSON.stringify([`1:${b.id}`, '2:smoke-x3', '3:smoke-x1', '4:smoke-x2']) && four.length === MAX_CHOICES && fullNote
      && JSON.stringify(three) === JSON.stringify([`1:${b.id}`, '2:smoke-x1', '3:smoke-x2'])
      && same(menuFour, four) && same(inspFour, four) && same(menuThree, three) && same(inspThree, three) && back.length === 1 && back[0] === b.id && useProject.getState().clips.length === 2,
    four, menuFour, inspFour, fullNote, three, menuThree, inspThree, back };
});

await check('levels: Start Point (L0), drill down into L1, Back to START, start scene change recomputes', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { focusClip } = await import('/src/store/player.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const st = useProject.getState(); const [a, b] = st.clips;
  st.setStartClip(null); focusClip(a.id); await sleep(400);
  // The Editor shows only the clip (#ID + name, a level-less monitor badge); Story Flow's single row has the levels and Back.
  const { useMedia } = await import('/src/store/media.ts');
  const read = async () => {
    useMedia.getState().setStoryFlowOpen(false); await sleep(250);
    const editor = { name: q('[data-testid=editor-clip-name]')?.textContent.trim() ?? null, pills: document.querySelectorAll('[data-testid=level-pill]').length,
      totals: !!q('[data-testid=level-totals]'), back: !!q('[data-testid=level-back]'), badge: q('[data-testid=monitor-level-badge]')?.textContent.trim() ?? null };
    useMedia.getState().setStoryFlowOpen(true); await sleep(250);
    return { ...readOpen(), editor, shortBack: q('[data-testid=level-back]')?.textContent.trim() ?? null };
  };
  const readOpen = () => ({
    pills: [...document.querySelectorAll('[data-testid=level-pill]')].map((p) => p.textContent.trim() + (p.dataset.active ? '*' : '')),
    badge: q('[data-testid=monitor-level-badge]')?.textContent.trim() ?? null,
    sections: [...document.querySelectorAll('[data-testid=level-section-title]')].map((x) => x.textContent.trim()).join(),
    ids: [...document.querySelectorAll('[data-testid=link-thumb-id]')].map((x) => x.textContent.trim()),
    flow: q('[data-testid=level-flow]')?.textContent.trim() ?? null,
    active: useProject.getState().activeClipId,
  });
  const atStart = await read();
  q('[data-testid=link-thumb][data-level="1"] > button')?.click(); await sleep(400); // drill down into b
  const drilled = await read();
  q('[data-testid=level-back]')?.click(); await sleep(400);
  const back = await read();
  useProject.getState().setStartClip(b.id); await sleep(300); // b becomes L0: a is no longer reached
  const restarted = await read();
  useProject.getState().setStartClip(null); focusClip(a.id); await sleep(300);
  const clean = (x, tag) => !!x.editor.name?.startsWith(tag) && x.editor.pills === 0 && !x.editor.totals && !x.editor.back && !!x.editor.badge?.startsWith(`${tag} · `);
  const pass = atStart.pills.join() === 'Start Point (L0) · Active*,L1' && /^Start Point \(L0\)Clip #01/.test(atStart.badge ?? '') && clean(atStart, '#01')
    && atStart.sections === 'Start Point (L0),Level 1' && atStart.ids.join() === '#01,#02' && atStart.flow === 'Level flow: Start Point (L0) → Level 1 (1 choice defined)'
    && drilled.active === b.id && drilled.pills.join() === 'Start Point (L0),L1: Active*' && /^Level 1 · ActiveClip #02/.test(drilled.badge ?? '')
    && drilled.sections === 'Start Point (L0),Level 1' && clean(drilled, '#02') && drilled.shortBack === 'Back to L0 (#01)' && atStart.shortBack === null && drilled.flow?.startsWith('Level flow: Level 1 → Level 2 (0 choices')
    && back.active === a.id && clean(back, '#01')
    && restarted.active === a.id && restarted.sections === 'Start Point (L0),Not linked' && /^Not linked/.test(restarted.badge ?? '') && clean(restarted, '#01') && restarted.shortBack === 'Back to L0 (#02)' && restarted.flow === 'Level flow: not reached from the Start Point';
  return { pass, atStart, drilled, back, restarted };
});

await check('Add Video / Add Level: with no unused clip Add Video imports (hint); Add Level opens Level 1 and its picker; the panel lists every level and stays when the last link goes', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { focusClip } = await import('/src/store/player.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const st = useProject.getState(); const [a, b] = st.clips;
  focusClip(a.id); await sleep(300);
  const video = q('[data-testid=link-add-video]'); const level = q('[data-testid=link-add-level]');
  const titles = () => [...document.querySelectorAll('[data-testid=level-section-title]')];
  const atStart = { videoEnabled: !video?.disabled, videoImports: video?.getAttribute('aria-haspopup') === 'dialog', hint: q('[data-testid=link-add-hint]')?.textContent.trim() ?? null, level: level?.textContent.trim(),
    headers: titles().map((t) => t.textContent.trim()).join(), amber: titles()[0]?.className.includes('bg-amber-400'), blue: titles()[1]?.className.includes('bg-blue-600') };
  level?.click(); await sleep(500);
  const opened = {
    active: useProject.getState().activeClipId === b.id,
    pill: q('[data-testid=level-pill][data-active]')?.textContent.trim(),
    addFor: q('[data-testid=link-add-for]')?.textContent.trim(),
    picker: !!q('[data-testid=editor-link-menu]'),
    rows: [...document.querySelectorAll('[data-testid=editor-link-option]')].map((o) => o.dataset.target),
    activeCard: q('[data-testid=link-thumb][data-active]')?.dataset.target === b.id,
  };
  q('[data-testid=editor-link-menu]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(300);
  // Cancelled with nothing added: the story still has a → b, so the panel stays.
  const kept = !q('[data-testid=editor-link-menu]') && !!q('[data-testid=link-strip]');
  focusClip(a.id); await sleep(300);
  // Removing the last link of the whole story keeps Story Flow open (the mode changes only from the header); the link is put back.
  q('[data-testid=link-thumb-unlink]')?.click(); await sleep(300);
  const unlinked = !!q('[data-testid=link-strip]') && useProject.getState().clips[0].choices.length === 0;
  useProject.getState().addChoice(a.id, b.id); await sleep(300);
  const back = !!q('[data-testid=link-strip]');
  const pass = atStart.videoEnabled && atStart.videoImports && /Add Video imports/.test(atStart.hint ?? '') && unlinked && back && atStart.level === 'Add Level (L2)'
    && atStart.headers === 'Start Point (L0),Level 1' && atStart.amber && atStart.blue
    && opened.active && opened.pill === 'L1: Active' && /^Adds to #02.*→ Level 2$/.test(opened.addFor ?? '') && opened.picker && opened.rows.join() === a.id && opened.activeCard && kept;
  return { pass, atStart, opened, kept, unlinked, back };
});

await check('level pills open any level; Remove level asks once, unlinks the level and stays in Story Flow', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { focusClip } = await import('/src/store/player.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const st = useProject.getState(); const [a, b] = st.clips;
  focusClip(a.id); await sleep(300);
  const pill = (n) => q(`[data-testid=level-pill][data-level="${n}"]`);
  const pointer = getComputedStyle(pill(1)).cursor === 'pointer';
  pill(1)?.click(); await sleep(400);
  const toL1 = useProject.getState().activeClipId === b.id && pill(1)?.dataset.active === 'true';
  pill(0)?.click(); await sleep(400);
  const toL0 = useProject.getState().activeClipId === a.id;
  const remove = q('[data-testid=level-section][data-level="1"] [data-testid=level-remove]');
  const noL0Remove = !q('[data-testid=level-section][data-level="0"] [data-testid=level-remove]');
  remove?.click(); await sleep(200);
  const asked = remove?.dataset.confirm === 'true' && useProject.getState().clips[0].choices.length === 1;
  remove?.click(); await sleep(400);
  const removed = useProject.getState().clips[0].choices.length === 0 && !!q('[data-testid=link-strip]'); // Story Flow stays open: the mode changes only from the header
  useProject.getState().addChoice(a.id, b.id); await sleep(300);
  const tree = q('[data-testid=story-tree-toggle]');
  tree?.click(); let view = null; for (let i = 0; i < 40 && !(view = q('[data-testid=story-tree-view] [data-testid=flow-clip]')); i++) await sleep(100);
  const treeOpen = !!view && tree?.getAttribute('aria-pressed') === 'true';
  tree?.click(); await sleep(300);
  const treeClosed = !q('[data-testid=story-tree-view]');
  const ids = { media: [...document.querySelectorAll('[data-testid=media-clip-id]')].map((x) => x.textContent.trim()).join(), timeline: [...document.querySelectorAll('[data-testid=timeline-clip-id]')].map((x) => x.textContent.trim()).join() };
  const pass = pointer && toL1 && toL0 && noL0Remove && asked && removed && treeOpen && treeClosed && ids.media === '#01,#02' && ids.timeline === '#01,#02';
  return { pass, pointer, toL1, toL0, noL0Remove, asked, removed, treeOpen, treeClosed, ids };
});

await check('Story Flow panel: the header Editor switch closes it (timeline back to full height), Story Flow reopens it, levels are divided and tinted; the timeline splitter collapses / expands / nudges', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { focusClip } = await import('/src/store/player.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  focusClip(useProject.getState().clips[0].id); await sleep(300);
  const btn = { click: () => q('[data-testid=mode-story-flow]')?.click() };
  const toEditor = () => q('[data-testid=mode-editor]')?.click();
  const open = !!q('[data-testid=link-strip]') && q('[data-testid=mode-story-flow]')?.getAttribute('aria-pressed') === 'true';
  const tinted = q('[data-testid=level-section][data-level="1"] [data-testid=link-thumb] > button')?.className.includes('bg-blue-500/[0.08]');
  const divided = q('[data-testid=level-section][data-level="1"]')?.className.includes('border-t');
  const monitorBefore = q('[data-testid=monitor-level-badge]')?.parentElement?.getBoundingClientRect().width ?? 0;
  // Beside Story Flow the monitor is a compact side preview and the list gets most of the width; one bar row, no panel header.
  const listW = q('[data-testid=link-strip]')?.getBoundingClientRect().width ?? 0;
  const compact = monitorBefore > 0 && monitorBefore <= 400 && listW > monitorBefore && !!q('[data-testid=level-bar][data-flow]');
  toEditor(); await sleep(400);
  const closed = !q('[data-testid=link-strip]') && q('[data-testid=mode-story-flow]')?.getAttribute('aria-pressed') === 'false';
  const monitorAfter = q('[data-testid=monitor-level-badge]')?.parentElement?.getBoundingClientRect().width ?? 0;
  // Without Story Flow the timeline is back at its full height (it opens collapsed beside Story Flow).
  const fullTimeline = Math.round(q('[data-testid=timeline-box]')?.getBoundingClientRect().height ?? 0) === 288;
  btn.click(); await sleep(300);
  const reopened = !!q('[data-testid=link-strip]');
  toEditor(); await sleep(300);
  const toggledShut = !q('[data-testid=link-strip]');
  btn.click(); await sleep(300);
  // The splitter: Story Flow opens with the timeline collapsed (V1 still in full); the chevron and the keyboard resize it.
  const box = () => Math.round(q('[data-testid=timeline-box]')?.getBoundingClientRect().height ?? 0);
  const collapsedH = box();
  q('[data-testid=timeline-collapse]')?.click(); await sleep(300);
  const expandedH = box();
  const split = q('[data-testid=timeline-splitter]'); split?.focus();
  split?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await sleep(200);
  const nudgedH = box();
  const { useMedia } = await import('/src/store/media.ts'); useMedia.getState().setTimelineHeight(null); await sleep(200);
  const pass = open && tinted && divided && compact && closed && fullTimeline && monitorAfter > monitorBefore && reopened && toggledShut && !!q('[data-testid=link-strip]')
    && collapsedH === 200 && expandedH === 288 && nudgedH === 272;
  return { pass, open, tinted, divided, compact, listW: Math.round(listW), closed, monitorBefore: Math.round(monitorBefore), monitorAfter: Math.round(monitorAfter), fullTimeline, reopened, toggledShut, collapsedH, expandedH, nudgedH };
});

await check('side panels collapse from the header; Editor | Story Flow sits in the header and Story Tree shows only in Story Flow; Add Level with nothing outside the story imports a new clip; Not-linked cards link in one click', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { focusClip } = await import('/src/store/player.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const st = useProject.getState(); const [a, b] = st.clips;
  focusClip(a.id); await sleep(300);
  q('[data-testid=toggle-media-panel]')?.click(); q('[data-testid=toggle-inspector]')?.click(); await sleep(300);
  const hidden = !q('[data-testid=media-panel]') && !q('[data-testid=inspector-panel]');
  q('[data-testid=toggle-media-panel]')?.click(); q('[data-testid=toggle-inspector]')?.click(); await sleep(300);
  const shown = !!q('[data-testid=media-panel]') && !!q('[data-testid=inspector-panel]');
  const placed = !!q('header [data-testid=mode-story-flow][aria-pressed=true]') && document.querySelectorAll('[data-testid=level-bar] [data-testid=story-tree-toggle]').length === 1;
  q('[data-testid=mode-editor]')?.click(); await sleep(300);
  const noTree = !q('[data-testid=story-tree-toggle]') && !q('[data-testid=level-pill]') && !!q('[data-testid=level-bar] [data-testid=editor-clip-name]');
  q('[data-testid=mode-story-flow]')?.click(); await sleep(300);
  const treeBack = !!q('[data-testid=story-tree-toggle]');
  focusClip(b.id); await sleep(300); // b (Level 1) has no choices yet
  const lvl = q('[data-testid=link-add-level]');
  const firstLabel = lvl?.textContent.trim(); const firstFlag = lvl?.dataset.first === 'true' && !lvl?.disabled;
  // Every other clip is already in the story (it would only loop back): Add Level goes straight to importing a new video.
  const picker = lvl?.getAttribute('aria-haspopup') === 'dialog' && /import a video/.test(lvl?.title ?? '');
  // An extra clip nobody links to: its Not-linked card links it from the selected clip in one click.
  useProject.getState().addClip({ ...useProject.getState().clips[1], id: 'smoke-loose', name: 'Loose end', fileName: 'loose.mp4', choices: [] });
  focusClip(a.id); await sleep(300);
  q('[data-testid=link-thumb][data-target="smoke-loose"] [data-testid=link-thumb-link]')?.click(); await sleep(300);
  const linked = useProject.getState().clips[0].choices.some((c) => c.targetClipId === 'smoke-loose') && q('[data-testid=link-thumb][data-target="smoke-loose"]')?.dataset.level === '1';
  useProject.getState().removeClip('smoke-loose'); await sleep(300);
  const pass = hidden && shown && placed && noTree && treeBack && firstLabel === 'Add Level 2 clip' && firstFlag && picker && linked && useProject.getState().clips.length === 2;
  return { pass, hidden, shown, placed, noTree, treeBack, firstLabel, firstFlag, picker, linked };
});

await check('Story Tree toggle: opens the level graph in the Editor, a node click opens that clip, levels stay in sync', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { focusClip } = await import('/src/store/player.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const st = useProject.getState(); const [a, b] = st.clips;
  focusClip(a.id); await sleep(200);
  const toggle = q('[data-testid=story-tree-toggle]');
  const closedBefore = toggle?.getAttribute('aria-pressed') === 'false' && !q('[data-testid=story-tree-view]');
  toggle?.click();
  let view = null; for (let i = 0; i < 40 && !(view = q('[data-testid=story-tree-view] [data-testid=flow-clip]')); i++) await sleep(100);
  await sleep(300);
  const pressed = toggle?.getAttribute('aria-pressed') === 'true';
  const nodes = [...document.querySelectorAll('[data-testid=flow-clip]')].map((n) => `${n.querySelector('[data-testid=flow-clip-level]').textContent}|${n.querySelector('[data-testid=flow-clip-id]').textContent}`);
  const numbers = [...document.querySelectorAll('[data-testid=flow-edge-number]')].map((n) => n.textContent.trim());
  q(`[data-testid=flow-clip][data-clip="${b.id}"]`)?.click(); await sleep(400);
  const afterClick = {
    active: useProject.getState().activeClipId === b.id,
    node: q(`[data-testid=flow-clip][data-clip="${b.id}"]`)?.dataset.active === 'true',
    pill: q('[data-testid=level-pill][data-active]')?.textContent.trim(),
    inspector: q('[data-testid=level-flow]')?.textContent.trim(),
  };
  toggle?.click(); await sleep(300);
  const closed = !q('[data-testid=story-tree-view]') && toggle?.getAttribute('aria-pressed') === 'false' && !!q('[data-testid=monitor-level-badge]');
  focusClip(a.id); await sleep(200);
  const pass = closedBefore && pressed && nodes.join() === 'Start Point (L0)|#01,L1|#02' && numbers.join() === '1'
    && afterClick.active && afterClick.node && afterClick.pill === 'L1: Active' && afterClick.inspector?.startsWith('Level flow: Level 1 → Level 2') && closed;
  return { pass, closedBefore, pressed, nodes, numbers, afterClick, closed };
});

await check('Link Settings edits the link’s button', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  document.querySelector('[data-testid=link-thumb-settings]')?.click(); await sleep(300);
  const pop = document.querySelector('[data-testid=editor-link-popover]');
  const input = pop?.querySelector('[data-testid=button-text]');
  if (input) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Go next'); input.dispatchEvent(new Event('input', { bubbles: true })); }
  await sleep(100);
  pop?.querySelector('[data-testid=button-style-outline]')?.click(); await sleep(100);
  pop?.querySelector('[data-testid=button-save]')?.click(); await sleep(300);
  const c = useProject.getState().clips[0].choices[0];
  return { pass: !!pop && c?.label === 'Go next' && c?.buttonStyle === 'outline' && !document.querySelector('[data-testid=editor-link-popover]'), opened: !!pop, label: c?.label, style: c?.buttonStyle };
});

{
  // Real mouse drags on the edge grips of a copy that is not selected and sits under a crossfade band
  // (the band covers both edges it joins; the grips must stay on top). Restores the sequence afterwards.
  const prep = await evaluate(send, async () => {
    const { useProject } = await import('/src/store/project.ts');
    const st = useProject.getState(); const before = JSON.stringify({ sequence: st.sequence, active: st.activeClipId, out: st.sequence[1].outPoint });
    st.setOverlap(st.sequence[1].id, 1); st.selectItem(st.sequence[0].id);
    await new Promise((r) => setTimeout(r, 400));
    const grip = (edge) => { const g = document.querySelector(`[data-testid=item-edge-${edge}][data-item-id="${st.sequence[1].id}"]`); const r = g?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2, onTop: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === g }; };
    return { before, in: grip('in'), out: grip('out') };
  }, []);
  const drag = async (g, dx) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 10; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x + (dx * k) / 10, y: g.y, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x + dx, y: g.y, button: 'left', clickCount: 1 }); await sleep(300);
  };
  if (prep.in) await drag(prep.in, 50);
  const afterIn = await evaluate(send, async () => { const { useProject } = await import('/src/store/project.ts'); const st = useProject.getState(); const it = st.sequence[1]; return { inPoint: it.inPoint, outPoint: it.outPoint, crossfade: it.transition?.duration ?? 0, selected: st.selectedItemId === it.id }; }, []);
  // Measure the right grip again: the left trim shortened the clip in place (the ruler scale doesn't re-fit).
  const outGrip = await evaluate(send, async () => { const { useProject } = await import('/src/store/project.ts'); const id = useProject.getState().sequence[1].id; const r = document.querySelector(`[data-testid=item-edge-out][data-item-id="${id}"]`)?.getBoundingClientRect() ?? document.querySelector('[data-testid=trim-out]')?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, []);
  if (outGrip) await drag(outGrip, -50);
  const afterOut = await evaluate(send, async (before) => {
    const { useProject } = await import('/src/store/project.ts'); const st = useProject.getState(); const it = st.sequence[1];
    const r = { inPoint: it.inPoint, outPoint: it.outPoint };
    const b = JSON.parse(before); useProject.setState({ sequence: b.sequence }); st.selectItem(null); st.setActiveClip(b.active);
    return r;
  }, [prep.before]);
  record('edge grips trim an unselected clip under a crossfade', {
    pass: !!prep.in?.onTop && !!prep.out?.onTop && afterIn.inPoint > 0.3 && afterIn.outPoint === JSON.parse(prep.before).out && afterIn.crossfade === 1 && afterIn.selected && afterOut.outPoint < JSON.parse(prep.before).out - 0.3 && afterOut.inPoint === afterIn.inPoint,
    gripOnTop: [!!prep.in?.onTop, !!prep.out?.onTop], afterIn, afterOut,
  });
}

{
  // Effect strips: real mouse drags move the strip, resize either edge (end / start stays fixed), stop at the 0.2 s
  // minimum, snap to the playhead with a guide and a floating range tip, and each drag is one undo step.
  const prep = await evaluate(send, async () => {
    const { useProject } = await import('/src/store/project.ts');
    const { player } = await import('/src/store/player.ts');
    const { useMedia } = await import('/src/store/media.ts');
    useMedia.getState().setStoryFlowOpen(false); useMedia.getState().setTimelineHeight(null);
    const st = useProject.getState(); const item = st.sequence[0];
    const before = JSON.stringify(st.sequence);
    const fxId = st.addFx(item.id, { kind: 'zoomIn', start: 0.5, duration: 1, intensity: 0.8, params: {} });
    player.pause(); player.seek(2.5); // the first copy starts at 0
    await new Promise((r) => setTimeout(r, 400));
    const box = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, left: r.left, right: r.right }; };
    const strip = box('[data-testid=fx-strip]');
    return { before, fxId, itemId: item.id, strip, pps: strip ? strip.w / 1 : 0 };
  }, []);
  const read = () => evaluate(send, async (itemId, fxId) => {
    const { useProject } = await import('/src/store/project.ts');
    const f = useProject.getState().sequence.find((i) => i.id === itemId)?.fx.find((x) => x.id === fxId);
    const r = (sel) => { const e = document.querySelector(sel)?.getBoundingClientRect(); return e && { x: e.left + e.width / 2, y: e.top + e.height / 2, left: e.left, right: e.right }; };
    return { start: f?.start, duration: f?.duration, body: r('[data-testid=fx-strip]'), startH: r('[data-testid=fx-start-handle]'), endH: r('[data-testid=fx-end-handle]') };
  }, [prep.itemId, prep.fxId]);
  const midDrag = () => evaluate(send, async () => ({ tip: document.querySelector('[data-testid=fx-drag-tip]')?.textContent.trim() ?? null, guide: !!document.querySelector('[data-testid=fx-snap-guide]') }), []);
  const dragBy = async (g, dx, peek) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 10; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x + (dx * k) / 10, y: g.y, button: 'left', buttons: 1 }); await sleep(30); }
    const seen = peek ? await midDrag() : null;
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x + dx, y: g.y, button: 'left', clickCount: 1 }); await sleep(250);
    return seen;
  };
  const pps = prep.pps;
  const s0 = await read();
  // Move right by 0.5 s: the start follows, the length stays.
  const tipMove = await dragBy(s0.body, 0.5 * pps, true);
  const moved = await read();
  // Right edge +0.5 s: longer, start fixed.
  await dragBy(moved.endH, 0.5 * pps);
  const longer = await read();
  // Left edge far right: stops at the 0.2 s minimum, end fixed.
  await dragBy(longer.startH, 5 * pps);
  const minimum = await read();
  // One undo puts back exactly the range before that drag.
  await evaluate(send, async () => { (await import('/src/store/history.ts')).undo(); }, []); await sleep(200);
  const undone = await read();
  // Snap: playhead at 2.0 s in the copy; drag the right edge to land 3 px past it.
  await evaluate(send, async (itemId) => { const { useProject } = await import('/src/store/project.ts'); const { player } = await import('/src/store/player.ts'); player.seek(2.0); }, [prep.itemId]); await sleep(200);
  const cur = await read();
  const endAt = cur.start + cur.duration;
  const snapPeek = await dragBy(cur.endH, (2.0 - endAt) * pps + 3, true);
  const snapped = await read();
  await evaluate(send, async (before) => { const { useProject } = await import('/src/store/project.ts'); useProject.setState({ sequence: JSON.parse(before) }); useProject.getState().selectItem(null); }, [prep.before]);
  const near = (a, b, e = 0.035) => Math.abs(a - b) <= e;
  record('effect strips: drag to move, edges resize (other edge fixed), 0.2 s minimum, snap guide + range tip, one undo step per drag', {
    pass: !!prep.strip && near(moved.start, 1.0, 0.06) && near(moved.duration, 1, 0.001) && !!tipMove?.tip && /–/.test(tipMove.tip)
      && near(longer.start, moved.start) && near(longer.duration, 1.5, 0.06) && minimum.duration >= 0.2 && minimum.duration < 0.21 && near(minimum.start + minimum.duration, longer.start + longer.duration, 0.001)
      && near(undone.start, longer.start, 0.001) && near(undone.duration, longer.duration, 0.001)
      && near(snapped.start + snapped.duration, 2.0, 0.001) && !!snapPeek?.guide,
    pps: Math.round(pps), s0: [s0.start, s0.duration], moved: [moved.start, moved.duration], tip: tipMove?.tip, longer: [longer.start, longer.duration],
    minimum: [minimum.start, minimum.duration], undone: [undone.start, undone.duration], snapped: [snapped.start, snapped.duration], guide: snapPeek?.guide,
  });
}

{
  // Color keyframes: the preset row stays on one line; ◆ Keyframe + a slider move at another time make two keys that
  // the monitor interpolates; the timeline diamond drags in time (one undo step); Rec during playback writes throttled keys.
  const prep = await evaluate(send, async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const { useProject } = await import('/src/store/project.ts');
    const { player } = await import('/src/store/player.ts');
    const { useMedia } = await import('/src/store/media.ts');
    const st = useProject.getState(); const item = st.sequence[0];
    const before = JSON.stringify(st.sequence);
    player.pause(); st.selectItem(item.id); useMedia.getState().focusInspector('color');
    player.seek(0.5); await sleep(400);
    const presets = [...document.querySelectorAll('[data-testid=color-section] button[aria-pressed]')].filter((b) => !b.dataset.testid);
    const oneLine = presets.length >= 2 && presets.every((b) => b.getBoundingClientRect().height <= 29 && b.scrollWidth <= b.clientWidth + 1 && getComputedStyle(b).whiteSpace === 'nowrap');
    document.querySelector('[data-testid=color-key-toggle]')?.click(); await sleep(150);
    player.seek(1.5); await sleep(250);
    const setRange = (label, v) => { const el = document.querySelector(`[data-testid=color-section] input[aria-label="${label}"]`); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); };
    setRange('Brightness', 1.4); await sleep(150);
    player.seek(1.0); await sleep(400);
    const filter = document.querySelector(`video[data-item="${item.id}"]`)?.style.filter ?? '';
    const keys = useProject.getState().sequence[0].colorKeys ?? [];
    const diamonds = [...document.querySelectorAll(`[data-testid=color-keys-row][data-item="${item.id}"] [data-testid=color-key]`)].map((d) => { const r = d.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    return { before, itemId: item.id, oneLine, keys: keys.map((k) => [k.t, k.brightness]), filter, diamonds };
  }, []);
  let moved = null; let undone = null; let rec = null;
  if (prep.diamonds.length === 2) {
    const pps = (prep.diamonds[1].x - prep.diamonds[0].x) / (prep.keys[1][0] - prep.keys[0][0]);
    const g = prep.diamonds[1]; const dx = 0.5 * pps;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 10; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x + (dx * k) / 10, y: g.y, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x + dx, y: g.y, button: 'left', clickCount: 1 }); await sleep(250);
    const keysNow = () => evaluate(send, async () => ((await import('/src/store/project.ts')).useProject.getState().sequence[0].colorKeys ?? []).map((k) => k.t), []);
    moved = await keysNow();
    await evaluate(send, async () => { (await import('/src/store/history.ts')).undo(); }, []); await sleep(200);
    undone = await keysNow();
    rec = await evaluate(send, async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const { useProject } = await import('/src/store/project.ts');
      const { player } = await import('/src/store/player.ts');
      const id = useProject.getState().sequence[0].id;
      useProject.getState().setColorKeys(id, undefined);
      document.querySelector('[data-testid=color-record]')?.click(); await sleep(100);
      player.seek(0.2); player.play(); await sleep(300);
      const el = () => document.querySelector('[data-testid=color-section] input[aria-label="Saturation"]');
      let events = 0;
      for (let i = 0; i < 30; i++) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el(), String(1 - i / 40)); el().dispatchEvent(new Event('input', { bubbles: true })); events++; await sleep(20); }
      player.pause(); await sleep(100);
      document.querySelector('[data-testid=color-record]')?.click();
      const keys = useProject.getState().sequence[0].colorKeys ?? [];
      return { events, keys: keys.length, last: keys.at(-1)?.saturation };
    }, []);
  }
  await evaluate(send, async (before) => { const { useProject } = await import('/src/store/project.ts'); useProject.setState({ sequence: JSON.parse(before) }); useProject.getState().selectItem(null); }, [prep.before]);
  const near = (a, b, e = 0.035) => Math.abs(a - b) <= e;
  const m = /brightness\(([\d.]+)\)/.exec(prep.filter);
  record('color keyframes: presets on one line, ◆ Keyframe + slider make two keys, monitor interpolates between them, diamond drag moves a key (one undo step), Rec during playback writes throttled keys', {
    pass: prep.oneLine && prep.keys.length === 2 && near(prep.keys[0][0], 0.5) && near(prep.keys[1][0], 1.5) && prep.keys[1][1] === 1.4
      && !!m && near(Number(m[1]), 1.2, 0.02) && prep.diamonds.length === 2
      && !!moved && near(moved[1], 2.0, 0.07) && !!undone && near(undone[1], 1.5)
      && !!rec && rec.keys >= 2 && rec.keys < rec.events && rec.last < 1,
    oneLine: prep.oneLine, keys: prep.keys, filter: prep.filter, diamonds: prep.diamonds.length, moved, undone, rec,
  });
}

await check('Story Flow footer never targets a Not linked clip: with no links, a looked-at clip leaves Add Level 1 on L0 (enabled), and Link to L0 as Level 1 links it in one click', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { useMedia } = await import('/src/store/media.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const saved = useProject.getState().clips;
  const savedActive = useProject.getState().activeClipId;
  try {
    // No links anywhere: L0 has no Level 1 yet.
    useProject.setState({ clips: saved.map((c) => ({ ...c, choices: [] })) });
    await sleep(300);
    useMedia.getState().setStoryFlowOpen(true);
    const st = useProject.getState();
    const root = st.startClipId ?? st.sequence[0]?.clipId ?? st.clips[0].id;
    const other = st.clips.find((c) => c.id !== root && c.kind !== 'audio');
    useProject.getState().setActiveClip(other.id);
    await sleep(400);
    const lvl = q('[data-testid=link-add-level]');
    const before = {
      host: q('[data-testid=link-add-for]')?.dataset.host, enabled: !!lvl && !lvl.disabled, label: lvl?.textContent?.trim(),
      linkToL0: q('[data-testid=link-to-l0]')?.textContent?.trim() ?? null,
    };
    // Add Level 1 on L0 opens the picker (not a dead end).
    lvl?.click(); await sleep(300);
    const picker = !!document.querySelector('[role=listbox]');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await sleep(200);
    q('[data-testid=link-to-l0]')?.click(); await sleep(400);
    const after = {
      linked: useProject.getState().clips.find((c) => c.id === root).choices.some((ch) => ch.targetClipId === other.id),
      host: q('[data-testid=link-add-for]')?.dataset.host, button: !!q('[data-testid=link-to-l0]'),
    };
    return {
      pass: before.host === root && before.enabled && /Add Level 1 clip/.test(before.label ?? '') && /to L0 as Level 1/.test(before.linkToL0 ?? '')
        && picker && after.linked && after.host === other.id && !after.button,
      before, picker, after,
    };
  } finally {
    useProject.setState({ clips: saved });
    useProject.getState().setActiveClip(savedActive);
    await sleep(300);
  }
});

await check('Level 3+: from a Level 2 clip, + Add Level 3 clip opens the picker (new clips first, clips already in the story marked "loops back"), picking a Not linked clip adds Level 3 to the list, the pills and the Story Tree', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { useMedia } = await import('/src/store/media.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (sel) => document.querySelector(sel);
  const saved = useProject.getState().clips;
  const savedStart = useProject.getState().startClipId;
  const savedActive = useProject.getState().activeClipId;
  const savedSeq = useProject.getState().sequence;
  const savedSerial = useProject.getState().lastSerial;
  try {
    // L0 → a, b; a → c, d (Level 2); x not linked. Placeholder clips fill in when the project has fewer than six.
    useProject.setState({ clips: saved.map((k) => ({ ...k, choices: [] })) });
    for (let i = useProject.getState().clips.filter((k) => k.kind !== 'audio').length; i < 6; i++)
      useProject.getState().addClip({ id: `l3-fill-${i}`, name: `Fill ${i}`, fileName: `fill-${i}.mp4`, fileSize: 1, mimeType: 'video/mp4', duration: 3, width: 1280, height: 720, thumbnail: '', waveform: null, waveformStatus: 'none', choices: [], position: null });
    const [s0, a, b, c, d, x] = useProject.getState().clips.filter((k) => k.kind !== 'audio');
    const st = useProject.getState();
    st.setStartClip(s0.id);
    st.addChoice(s0.id, a.id); st.addChoice(s0.id, b.id); st.addChoice(a.id, c.id); st.addChoice(a.id, d.id);
    await sleep(300);
    useMedia.getState().setStoryFlowOpen(true);
    useProject.getState().setActiveClip(d.id);
    await sleep(500);
    const btn = q('[data-testid=link-add-level]');
    const label = btn?.textContent?.trim();
    btn?.click(); await sleep(400);
    const groups = [...document.querySelectorAll('[data-testid=editor-link-menu] [data-testid^=link-group]')].map((g) => g.dataset.testid);
    const loops = document.querySelectorAll('[data-testid=editor-link-menu] [data-loops]').length;
    const opt = q(`[data-testid=editor-link-option][data-target="${x.id}"]`);
    opt?.click(); await sleep(500);
    const linked = useProject.getState().clips.find((k) => k.id === d.id).choices.some((ch) => ch.targetClipId === x.id);
    const sections = [...document.querySelectorAll('[data-testid=level-section]')].map((sct) => sct.dataset.level);
    const pills = [...document.querySelectorAll('[data-testid=level-bar] button')].map((p) => p.textContent.trim());
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await sleep(150);
    useMedia.getState().setStoryTreeOpen(true);
    let tree = [];
    for (let i = 0; i < 40 && !tree.length; i++) { await sleep(150); tree = [...document.querySelectorAll('.react-flow__node')].map((n) => n.textContent); }
    const l3InTree = tree.some((t) => /L3/.test(t));
    useMedia.getState().setStoryTreeOpen(false);
    return {
      pass: label === 'Add Level 3 clip' && groups[0] === 'link-group-new' && groups.includes('link-group-loop') && loops >= 3 && linked
        && sections.includes('3') && pills.some((p) => /^L3/.test(p)) && l3InTree,
      label, groups, loops, linked, sections, pills: pills.filter((p) => /^L\d|Start/.test(p)), l3InTree, treeNodes: tree.length,
    };
  } finally {
    useProject.setState({ clips: saved, sequence: savedSeq, lastSerial: savedSerial });
    useProject.getState().setStartClip(savedStart);
    useProject.getState().setActiveClip(savedActive);
    await sleep(300);
  }
});

{
  // Free audio lanes: three audio clips (two crossfading on A2, the third routed to A3); real mouse drags move a
  // clip, trim its end, raise its volume line (tip shows %) and lengthen its Fade In; each drag is one undo step;
  // the Inspector shows the clip; Play starts its <audio> at the right source time. Restores the project afterwards.
  const prep = await evaluate(send, async () => {
    const { useProject } = await import('/src/store/project.ts');
    const { useMedia } = await import('/src/store/media.ts');
    const { player } = await import('/src/store/player.ts');
    useMedia.getState().setStoryFlowOpen(false); useMedia.getState().setTimelineHeight(null);
    player.pause(); player.seek(0);
    const st = useProject.getState(); const [c0, c1] = st.clips;
    const a = st.addAudioClip(c0.id, 0, 0); const b = st.addAudioClip(c1.id, 4, 0); const c = st.addAudioClip(c1.id, 0.5, 0);
    await new Promise((r) => setTimeout(r, 400));
    document.querySelector('[data-testid=audio-lanes]')?.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 200));
    const clips = useProject.getState().audioClips;
    const bar = document.querySelector(`[data-testid=audio-clip][data-audio-id="${c}"]`)?.getBoundingClientRect();
    return {
      ids: { a, b, c }, lanes: clips.map((x) => x.lane), headers: document.querySelectorAll('[data-testid=audio-lane-header]').length,
      crossfades: document.querySelectorAll('[data-testid=audio-crossfade]').length,
      a1Lines: document.querySelectorAll('[data-testid=a1-volume-line]').length, items: st.sequence.length,
      pps: bar ? bar.width / 5 : 0,
    };
  }, []);
  const c = prep.ids.c;
  const read = () => evaluate(send, async (id) => {
    const { useProject } = await import('/src/store/project.ts');
    const a = useProject.getState().audioClips.find((x) => x.id === id);
    const box = (sel) => { const e = document.querySelector(sel); const r = e?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, left: r.left, right: r.right, top: r.top, onTop: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === e }; };
    const root = `[data-testid=audio-clip][data-audio-id="${id}"]`;
    return { a, body: box(root), out: box(`${root} [data-testid=audio-edge-out]`), line: box(`${root} [data-testid=audio-volume-line]`), fadeIn: box(`${root} [data-testid=audio-fade-in]`) };
  }, [c]);
  const tip = () => evaluate(send, async () => document.querySelector('[data-testid=audio-envelope-tip]')?.textContent ?? null, []);
  const dragBy = async (g, dx, dy, peek) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 10; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x + (dx * k) / 10, y: g.y + (dy * k) / 10, button: 'left', buttons: 1 }); await sleep(30); }
    const seen = peek ? await tip() : null;
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x + dx, y: g.y + dy, button: 'left', clickCount: 1 }); await sleep(250);
    return seen;
  };
  const pps = prep.pps;
  const s0 = await read();
  // Body: one body grab 0.3 s from the left edge, moved +1 s along its lane.
  await dragBy({ x: s0.body.left + 0.3 * pps, y: s0.body.y + s0.body.h / 4 }, pps, 0);
  const moved = await read();
  const inspector = await evaluate(send, async () => !!document.querySelector('[data-testid=audio-inspector]'), []);
  await evaluate(send, async () => { (await import('/src/store/history.ts')).undo(); }, []); await sleep(200);
  const undone = await read();
  // Out edge −0.5 s.
  await dragBy(undone.out, -0.5 * pps, 0);
  const trimmed = await read();
  // Volume line up a quarter of the bar: 150 %.
  const volTip = await dragBy(trimmed.line, 0, -trimmed.body.h / 4 + 0, true);
  const louder = await read();
  // Fade In handle +0.5 s.
  const fadeTip = await dragBy(louder.fadeIn, 0.5 * pps, 0, true);
  const faded = await read();
  // Play from 1.0 s: the clip's <audio> plays, near source 0.5 s (start 0.5).
  const play = await evaluate(send, async (id) => {
    const { player } = await import('/src/store/player.ts');
    player.seek(1.0); player.play(); await new Promise((r) => setTimeout(r, 700));
    const el = document.querySelector(`[data-testid=audio-clip-player][data-audio-id="${id}"]`);
    const r = { playing: !!el && !el.paused, time: el?.currentTime ?? -1, voices: [...document.querySelectorAll('[data-testid=audio-clip-player]')].filter((x) => !x.paused).length };
    player.pause(); return r;
  }, [c]);
  await evaluate(send, async () => {
    const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
    useProject.setState({ audioClips: [] }); useMedia.getState().selectAudio(null);
  }, []);
  const near = (x, y, e = 0.07) => Math.abs(x - y) <= e;
  record('audio lanes: overlap routes to A3, same-lane crossfade, drag moves, edge trims, volume line (0–200% tip), Fade In handle, one undo step per drag, Inspector, simultaneous playback', {
    pass: prep.lanes.join() === '0,0,1' && prep.headers === 2 && prep.crossfades === 1 && prep.a1Lines === prep.items && pps > 0
      && near(moved.a.start, 1.5) && moved.a.lane === 1 && inspector && near(undone.a.start, 0.5, 0.001)
      && near(trimmed.a.outPoint, 4.5) && trimmed.a.start === undone.a.start
      && near(louder.a.volume, 1.5, 0.06) && /%/.test(volTip ?? '')
      && near(faded.a.fadeIn, 0.5) && /Fade In/.test(fadeTip ?? '')
      && play.playing && play.time > 0.3 && play.time < 1.6 && play.voices >= 2,
    prep, moved: moved.a && [moved.a.start, moved.a.lane], inspector, undone: undone.a?.start, trimmed: trimmed.a && [trimmed.a.inPoint, trimmed.a.outPoint],
    volume: louder.a?.volume, volTip, fadeIn: faded.a?.fadeIn, fadeTip, play, grips: [s0.out?.onTop, s0.line?.onTop],
  });
}

{
  // Audio panel: the compact Audio toggle right beside Story Flow (h-6, 11 px) opens a slim panel beside the monitor
  // listing the V1 copies' own sound (Detach, one undo step) and the free audio clips; Import Audio (.wav) makes an
  // audio source that stays off V1 / Media / the story; per-clip Download and Export Mix produce PCM .wav files.
  const setup = await evaluate(send, async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const { useProject } = await import('/src/store/project.ts');
    const { useMedia } = await import('/src/store/media.ts');
    const { encodeWav } = await import('/src/lib/export/audioExport.ts');
    const { importAudioFiles } = await import('/src/lib/importer.ts');
    useMedia.getState().setStoryFlowOpen(false); await sleep(300);
    const story = document.querySelector('[data-testid=level-bar]')?.getBoundingClientRect();
    const toggleEl = document.querySelector('[data-testid=level-bar] [data-testid=audio-panel-toggle]');
    const tg = toggleEl?.getBoundingClientRect();
    // In the clean Editor row (no levels), at its right end, centred in the row.
    const besideStory = !!story && !!tg && story.right - tg.right >= 0 && story.right - tg.right < 24 && Math.abs((tg.top + tg.height / 2) - (story.top + story.height / 2)) < 3 && !document.querySelector('[data-testid=level-pill]');
    const compact = !!tg && Math.round(tg.height) === 24 && getComputedStyle(toggleEl).fontSize === '11px';
    toggleEl?.click(); await sleep(400);
    const panel = document.querySelector('[data-testid=audio-panel]');
    const monitor = document.querySelector('[data-testid=monitor]') ?? document.querySelector('video')?.closest('div');
    const items = useProject.getState().sequence.length;
    const embedded = document.querySelectorAll('[data-testid=audio-panel-embedded]').length;
    const mediaBefore = document.querySelectorAll('[data-testid=media-clip]').length;
    // A 1.5 s stereo tone as a .wav file.
    const sr = 48000; const n = Math.round(1.5 * sr); const l = new Float32Array(n);
    for (let i = 0; i < n; i++) l[i] = 0.3 * Math.sin((2 * Math.PI * 440 * i) / sr);
    const file = new File([encodeWav([l, l.slice()], sr)], 'smoke-tone.wav', { type: 'audio/wav' });
    const res = await importAudioFiles([file], { start: 0.5 });
    await sleep(600);
    const st = useProject.getState();
    const src = st.clips.find((c) => c.fileName === 'smoke-tone.wav');
    const free = st.audioClips.find((a) => a.clipId === src?.id);
    return {
      besideStory, compact, panel: !!panel, panelW: panel ? Math.round(panel.getBoundingClientRect().width) : 0,
      items, embedded, imported: res.imported, kind: src?.kind, onV1: st.sequence.some((i) => i.clipId === src?.id),
      free: free && [free.start, free.inPoint, +free.outPoint.toFixed(2)], cards: document.querySelectorAll('[data-testid=audio-panel-clip]').length,
      waves: document.querySelectorAll('[data-testid=audio-panel-wave]').length,
      mediaSame: mediaBefore === document.querySelectorAll('[data-testid=media-clip]').length,
      notInStory: !document.querySelector('[data-testid=editor-clip-name]')?.textContent?.includes('smoke-tone'), monitor: !!monitor,
    };
  }, []);
  if (process.env.SMOKE_SHOT) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result?.data) { const { writeFileSync } = await import('node:fs'); writeFileSync(process.env.SMOKE_SHOT, Buffer.from(shot.result.data, 'base64')); console.log('screenshot ' + process.env.SMOKE_SHOT); }
  }
  const rest = await evaluate(send, async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const { useProject } = await import('/src/store/project.ts');
    const { useMedia } = await import('/src/store/media.ts');
    const { undo } = await import('/src/store/history.ts');
    // Downloads are caught at the <a download> click.
    const caught = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) caught.push({ name: this.download, href: this.href }); else click.call(this); };
    const head = async (c) => { const b = new Uint8Array(await (await fetch(c.href)).arrayBuffer()); return { name: c.name, bytes: b.length, riff: String.fromCharCode(...b.slice(0, 4)) + String.fromCharCode(...b.slice(8, 12)) }; };
    try {
      // Detach the first copy's sound: a new lane clip, the copy muted; undo restores both in one step.
      const before = useProject.getState().audioClips.length;
      const btn = document.querySelector('[data-testid=audio-panel-detach]');
      btn?.click(); await sleep(300);
      const s1 = useProject.getState();
      const detached = s1.audioClips.length === before + 1 && s1.sequence[0].muted === true;
      undo(); await sleep(300);
      const s2 = useProject.getState();
      const undone = s2.audioClips.length === before && s2.sequence[0].muted === false;
      // In place on A1: the A1 bar's inline Detach puts the sound on A1 itself (no new lane) and the copy's linked bar gives
      // way to it; the clip's inline Restore brings the linked sound back. (Any transition on the next copy is lifted first,
      // so the first copy's sound has A1 to itself, and put back afterwards.)
      const q = (sel) => document.querySelector(sel);
      const seq0 = useProject.getState().sequence;
      const firstItem = seq0[0].id;
      const overlap = seq0[1]?.transition?.fromItemId === firstItem ? seq0[1].transition.duration : 0;
      if (overlap) { useProject.getState().setOverlap(seq0[1].id, 0); await sleep(250); }
      const headersBefore = document.querySelectorAll('[data-testid=audio-lane-header]').length;
      q(`[data-testid=a1-item][data-item-id="${firstItem}"] [data-testid=a1-detach]`)?.click(); await sleep(300);
      const inA1 = useProject.getState().audioClips.find((a) => a.detachedFrom === firstItem);
      const a1Row = document.querySelector('[data-testid=a1-item]')?.parentElement?.getBoundingClientRect();
      const barBox = inA1 && q(`[data-testid=audio-clip][data-audio-id="${inA1.id}"]`)?.getBoundingClientRect();
      const a1 = {
        lane: inA1?.lane, newHeaders: document.querySelectorAll('[data-testid=audio-lane-header]').length - headersBefore,
        linkedBarGone: !q(`[data-testid=a1-item][data-item-id="${firstItem}"]`),
        onA1Row: !!a1Row && !!barBox && barBox.top >= a1Row.top - 1 && barBox.bottom <= a1Row.bottom + 1,
      };
      q(`[data-testid=audio-clip][data-audio-id="${inA1?.id}"] [data-testid=audio-restore-inline]`)?.click(); await sleep(300);
      a1.restored = !useProject.getState().audioClips.some((a) => a.detachedFrom === firstItem) && !useProject.getState().sequence[0].muted
        && !!q(`[data-testid=a1-item][data-item-id="${firstItem}"]`);
      if (overlap) { useProject.getState().setOverlap(useProject.getState().sequence[1].id, overlap); await sleep(250); }
      // Never locked: detach, then Restore (unmuted, detached copy removed); after deleting a detached copy, Detach works again.
      q('[data-testid=audio-panel-detach]')?.click(); await sleep(250);
      const restoreShown = !!q('[data-testid=audio-panel-restore]');
      q('[data-testid=audio-panel-restore]')?.click(); await sleep(250);
      const s3 = useProject.getState();
      const restored = s3.audioClips.length === before && s3.sequence[0].muted === false;
      q('[data-testid=audio-panel-detach]')?.click(); await sleep(250);
      const copy = useProject.getState().audioClips.find((a) => a.detachedFrom === useProject.getState().sequence[0].id);
      if (copy) useProject.getState().removeAudioClip(copy.id); await sleep(250);
      const again = q('[data-testid=audio-panel-detach]');
      const redetachable = !!again && !again.disabled && useProject.getState().sequence[0].muted === true;
      again?.click(); await sleep(250);
      const redetached = useProject.getState().audioClips.length === before + 1;
      q('[data-testid=audio-panel-restore]')?.click(); await sleep(250);
      const clean = useProject.getState().audioClips.length === before && !useProject.getState().sequence[0].muted;
      // Listen alone (▶ / ❚❚) on an imported clip and on a V1 copy: only the audition element plays.
      const { player } = await import('/src/store/player.ts');
      const aud = () => q('[data-testid=audition-player]');
      q('[data-testid=audio-panel-clip] [data-testid=audio-panel-listen]')?.click(); await sleep(500);
      const listenFree = { playing: !!aud() && !aud().paused, tag: aud()?.dataset.audition ?? '', timeline: player.store.getState().playing, time: aud()?.currentTime ?? -1 };
      q('[data-testid=audio-panel-clip] [data-testid=audio-panel-listen]')?.click(); await sleep(200);
      const stopped = !!aud() && aud().paused && aud().dataset.audition === '';
      q('[data-testid=audio-panel-embedded] [data-testid=audio-panel-listen]')?.click(); await sleep(500);
      const listenItem = { playing: !!aud() && !aud().paused, tag: aud()?.dataset.audition ?? '' };
      // Timeline Play stops listening.
      player.seek(0.6); player.play(); await sleep(400);
      const stopsOnPlay = aud()?.paused === true && useMedia.getState().audition === null;
      player.pause(); await sleep(150);
      // Solo (S): while the timeline plays only the soloed clip is heard — V1's own sound is silent.
      q('[data-testid=audio-panel-solo]')?.click(); await sleep(150);
      player.seek(0.6); player.play(); await sleep(600);
      const vids = [...document.querySelectorAll('video')].filter((v) => !v.paused);
      const freeEl = document.querySelector('[data-testid=audio-clip-player]');
      const solo = { pressed: q('[data-testid=audio-panel-solo]')?.getAttribute('aria-pressed'), videoVolumes: vids.map((v) => v.volume), freePlaying: !!freeEl && !freeEl.paused, freeVolume: freeEl?.volume ?? -1 };
      player.pause(); q('[data-testid=audio-panel-solo]')?.click(); await sleep(150);
      const soloOff = useMedia.getState().soloAudioIds.length === 0;
      // Per-clip Download (.wav of the trimmed, enveloped tone) and Export Mix.
      document.querySelector('[data-testid=audio-panel-download]')?.click();
      for (let i = 0; i < 50 && caught.length < 1; i++) await sleep(100);
      document.querySelector('[data-testid=audio-export-mix]')?.click();
      for (let i = 0; i < 100 && caught.length < 2; i++) await sleep(100);
      // Razor (Ctrl+B) on the selected imported clip at 1.0 s: two independent pieces #ID.1 / #ID.2, each its own panel
      // row; the Inspector's Download .wav saves just the selected piece; undo joins them again in one step.
      const tone = useProject.getState().audioClips.find((a) => useProject.getState().clips.find((c) => c.id === a.clipId)?.kind === 'audio');
      useMedia.getState().selectAudio(tone.id); player.pause(); player.seek(1.0); await sleep(250);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true }));
      await sleep(300);
      const pieces = useProject.getState().audioClips.filter((a) => a.clipId === tone.clipId).sort((x, y) => x.start - y.start);
      const tags = [...document.querySelectorAll('[data-testid=audio-panel-tag]')].map((e) => e.textContent.trim());
      const split = { pieces: pieces.map((p) => [p.start, p.inPoint, +p.outPoint.toFixed(3)]), tags, selected: useMedia.getState().selectedAudioId === pieces[1]?.id };
      q('[data-testid=audio-download]')?.click();
      for (let i = 0; i < 50 && caught.length < 3; i++) await sleep(100);
      undo(); await sleep(250);
      split.joined = useProject.getState().audioClips.filter((a) => a.clipId === tone.clipId).length === 1;
      const files = await Promise.all(caught.map(head));
      return { a1, split, detached, undone, restoreShown, restored, redetachable, redetached, clean, listenFree, stopped, listenItem, stopsOnPlay, solo, soloOff, files };
    } finally {
      HTMLAnchorElement.prototype.click = click;
      const st = useProject.getState();
      const src = st.clips.find((c) => c.fileName === 'smoke-tone.wav');
      useProject.setState({ audioClips: [] }); if (src) st.removeClip(src.id);
      useMedia.getState().selectAudio(null); useMedia.getState().setAudioPanelOpen(false);
      await sleep(200);
    }
  }, []);
  const [one, mix, piece] = rest.files ?? [];
  record('Audio panel: compact toggle in the Editor clip row, panel lists embedded + free sources, Import Audio (.wav) stays off V1 / story, Detach one undo step, inline Detach stays on A1 (no new lane) + inline Restore, Restore + re-detach (never locked), listen alone ▶ / ❚❚, Solo (S) silences V1, Ctrl+B splits an audio clip into #ID.1 / #ID.2 (one undo step), per-segment .wav download, Export Mix .wav', {
    pass: setup.besideStory && setup.compact && setup.panel && setup.embedded === setup.items && setup.imported === 1 && setup.kind === 'audio' && !setup.onV1
      && setup.free?.[0] === 0.5 && setup.cards === 1 && setup.waves === 1 && setup.mediaSame && setup.notInStory
      && rest.a1?.lane === -1 && rest.a1.newHeaders === 0 && rest.a1.linkedBarGone && rest.a1.onA1Row && rest.a1.restored
      && rest.detached && rest.undone && rest.restoreShown && rest.restored && rest.redetachable && rest.redetached && rest.clean
      && rest.listenFree?.playing && /^audio:/.test(rest.listenFree.tag) && !rest.listenFree.timeline && rest.listenFree.time > 0 && rest.stopped
      && rest.listenItem?.playing && /^item:/.test(rest.listenItem.tag) && rest.stopsOnPlay
      && rest.solo?.pressed === 'true' && rest.solo.videoVolumes.length > 0 && rest.solo.videoVolumes.every((v) => v === 0) && rest.solo.freePlaying && rest.solo.freeVolume > 0 && rest.soloOff
      && one?.riff === 'RIFFWAVE' && one.bytes === 44 + 72000 * 4 && /smoke-tone\.wav$/.test(one.name)
      && mix?.riff === 'RIFFWAVE' && /\.wav$/.test(mix.name) && mix.bytes > 44
      && JSON.stringify(rest.split?.pieces) === JSON.stringify([[0.5, 0, 0.5], [1, 0.5, 1.5]]) && rest.split.tags.some((t) => /\.1$/.test(t)) && rest.split.tags.some((t) => /\.2$/.test(t))
      && rest.split.selected && rest.split.joined && piece?.riff === 'RIFFWAVE' && /-part2\.wav$/.test(piece.name) && piece.bytes === 44 + 48000 * 4,
    setup, rest,
  });
}

await check('crossfade end between two copies of the same clip: the playhead never steps back, the outgoing copy never reappears, the incoming video is not seeked', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const { player } = await import('/src/store/player.ts');
  const { buildLayout } = await import('/src/lib/sequence.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = useProject.getState();
  const before = JSON.stringify(st.sequence);
  // Copy → copy of clip 1 with a 0.7 s crossfade at the start of the timeline.
  const clipId = st.sequence[0].clipId;
  st.insertItem(clipId, 1);
  useProject.getState().setOverlap(useProject.getState().sequence[1].id, 0.7);
  const l = buildLayout(useProject.getState().sequence, useProject.getState().clips);
  const [a, b] = l.items;
  player.pause(); player.seek(Math.max(0, a.end - 1.2)); await sleep(700);
  const slotOf = (item) => document.querySelector(`video[data-slot="${item.index % 2}"]`);
  const bEl = slotOf(b);
  let bSeeks = 0; let handedOver = false;
  const onSeek = () => { if (handedOver) bSeeks++; };
  bEl?.addEventListener('seeking', onSeek);
  const samples = [];
  player.play();
  const t0 = performance.now();
  await new Promise((done) => {
    const step = () => {
      const t = player.store.getState().currentTime;
      const aEl = slotOf(a);
      const aShown = aEl && aEl.dataset.item === a.id ? Number(getComputedStyle(aEl).opacity) : 0;
      samples.push({ t, aShown });
      if (t >= a.end) handedOver = true;
      if (performance.now() - t0 > 2200 || t > a.end + 0.8) return done();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  player.pause();
  bEl?.removeEventListener('seeking', onSeek);
  let backSteps = 0; let reappear = 0; let crossed = false;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].t < samples[i - 1].t - 1e-6) backSteps++;
    if (samples[i - 1].t >= a.end) crossed = true;
    if (crossed && samples[i].aShown > 0.01) reappear++;
  }
  useProject.setState({ sequence: JSON.parse(before) }); player.seek(0); await sleep(300);
  const reachedEnd = samples.some((s) => s.t >= a.end + 0.2);
  return { pass: reachedEnd && backSteps === 0 && reappear === 0 && bSeeks === 0, reachedEnd, backSteps, reappear, bSeeks, samples: samples.length, aEnd: +a.end.toFixed(3), last: +samples[samples.length - 1]?.t.toFixed(3) };
});

{
  // Trim Mode: Trim Start opens it without cutting; a real drag on the amber bracket moves the draft live;
  // Cancel restores the copy exactly; typed Start / End + Apply Trim keep the range (then undone for later checks).
  const open = await evaluate(send, async () => {
    const { useProject } = await import('/src/store/project.ts'); const { player } = await import('/src/store/player.ts');
    const st = useProject.getState(); st.selectItem(st.sequence[0].id); player.seek(0.1);
    const before = JSON.stringify(useProject.getState().sequence);
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Trim Start')?.click();
    await new Promise((r) => setTimeout(r, 400));
    const h = document.querySelector('[data-testid=trim-in]')?.getBoundingClientRect();
    return { before, uncut: JSON.stringify(useProject.getState().sequence) === before, bar: !!document.querySelector('[data-testid=trim-bar]'), bracket: h && { x: h.left + h.width / 2, y: h.top + h.height / 2 } };
  }, []);
  if (open.bracket) {
    const g = open.bracket;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x, y: g.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'left', clickCount: 1 });
    for (let k = 1; k <= 10; k++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: g.x + 6 * k, y: g.y, button: 'left', buttons: 1 }); await sleep(30); }
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x + 60, y: g.y, button: 'left', clickCount: 1 }); await sleep(300);
  }
  const out = await evaluate(send, async (before) => {
    const { useProject } = await import('/src/store/project.ts'); const { useTrim } = await import('/src/store/trim.ts'); const { undoEdit } = await import('/src/lib/commands.ts');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const item = () => useProject.getState().sequence[0];
    const dragged = item().inPoint; const stillOpen = !!useTrim.getState().session; const hatched = document.querySelectorAll('[data-testid=trim-cutoff]').length;
    document.querySelector('[data-testid=trim-cancel]')?.click(); await sleep(300);
    const restored = JSON.stringify(useProject.getState().sequence) === before && !useTrim.getState().session;
    [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Trim End')?.click(); await sleep(300);
    const set = (label, text) => { const el = document.querySelector(`input[aria-label="${label}"]`); el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); el.blur(); };
    set('Trim start', '1'); set('Trim end', '3.5'); await sleep(200);
    document.querySelector('[data-testid=trim-apply]')?.click(); await sleep(300);
    const applied = { inPoint: item().inPoint, outPoint: item().outPoint, closed: !useTrim.getState().session };
    undoEdit(); await sleep(200);
    return { dragged, stillOpen, hatched, restored, applied, undone: JSON.stringify(useProject.getState().sequence) === before };
  }, [open.before]);
  record('Trim Mode: Trim Start does not cut; drag, Cancel and Apply', {
    pass: open.uncut && open.bar && !!open.bracket && out.dragged > 0.3 && out.stillOpen && out.hatched >= 2 && out.restored && out.applied.inPoint === 1 && out.applied.outPoint === 3.5 && out.applied.closed && out.undone,
    uncut: open.uncut, bar: open.bar, ...out,
  });
}

await check('Choice Design Studio opens with the choice', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const st = useProject.getState(); const a = st.clips[0];
  useProject.getState().setTab('editor'); await new Promise((r) => setTimeout(r, 400));
  document.querySelector('[data-testid=design-choices]')?.click();
  let dlg; for (let i = 0; i < 50 && !(dlg = document.querySelector('[data-testid=choice-design]')); i++) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 1200));
  const hasChoice = !!dlg && dlg.innerText.includes('Go next');
  const cats = dlg ? ['Design', 'Text', 'Style', 'Layout', 'Animation', 'Behavior', 'Scene'].filter((c) => dlg.innerText.includes(c)).length : 0;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const { useMedia } = await import('/src/store/media.ts'); useMedia.getState().setChoiceDesignClip(null);
  useProject.getState().setTab('editor');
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
  // A free audio clip (A2) is mixed in as well.
  const audioId = s.addAudioClip(s.clips[1].id, 1, 0);
  const r = await exportMp4({ layout, overlays: s.overlays, audioClips: useProject.getState().audioClips, aspect: s.aspectRatio, urls: useMedia.getState().urls, signal: new AbortController().signal, onProgress: () => {} });
  useProject.getState().removeAudioClip(audioId);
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

await check('autosave status and Projects dialog', async () => {
  const { useLibrary, listLibrary } = await import('/src/store/library.ts');
  for (let i = 0; i < 30 && useLibrary.getState().saveStatus === 'saving'; i++) await new Promise((r) => setTimeout(r, 100));
  const status = document.querySelector('[data-testid=save-status]')?.textContent;
  document.querySelector('[data-testid=projects-button]').click();
  let rows = 0; for (let i = 0; i < 30 && !(rows = document.querySelectorAll('[data-testid=project-row]').length); i++) await new Promise((r) => setTimeout(r, 100));
  const current = document.querySelectorAll('[data-testid=project-row][data-current]').length;
  const recovery = document.querySelectorAll('[data-testid=recovery-row]').length;
  document.querySelector('[data-testid=save-to-file]').click(); await new Promise((r) => setTimeout(r, 300));
  const note = document.querySelector('[data-testid=media-not-included]')?.textContent ?? '';
  const videos = document.querySelectorAll('[data-testid=save-file-videos] li').length;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 400));
  const closed = !document.querySelector('[data-testid=projects-dialog]');
  return { pass: status === 'Saved' && rows === (await listLibrary()).length && rows >= 2 && current === 1 && recovery > 0 && note.includes('Video files are not included') && videos === 2 && closed,
    status, rows, current, recovery, mediaNote: note.slice(0, 40), videos, closed };
});

await check('duplicate, rename and open keep the edit and media links', async () => {
  const { useProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
  const L = await import('/src/store/library.ts');
  const original = L.useLibrary.getState().currentId; const before = useProject.getState().title;
  await L.duplicateProject(original);
  const copy = (await L.listLibrary()).find((p) => p.title === `${before} (copy)`);
  await L.renameProject(copy.id, 'Smoke copy');
  await L.openProject(copy.id);
  for (let i = 0; i < 50 && Object.keys(useMedia.getState().urls).length < 2; i++) await new Promise((r) => setTimeout(r, 100));
  const s = useProject.getState();
  const opened = L.useLibrary.getState().currentId === copy.id && s.title === 'Smoke copy' && s.clips.length === 2 && s.clips[0].choices.length === 1;
  const online = s.clips.every((c) => !!useMedia.getState().urls[c.id]);
  await L.renameProject(original, 'Smoke original');
  await L.openProject(original);
  const back = useProject.getState().title === 'Smoke original' && useProject.getState().clips.length === 2;
  return { pass: opened && online && back, opened, online, back };
});

await check('recovery point restores an earlier version', async () => {
  const { useProject } = await import('/src/store/project.ts'); const L = await import('/src/store/library.ts');
  const { flushSave } = await import('/src/lib/projectStorage.ts');
  const id = L.useLibrary.getState().currentId;
  useProject.getState().setTitle('Changed by mistake'); await flushSave();
  const snap = (await L.listRecoveryPoints()).find((p) => p.projectId === id && JSON.parse(p.payload).state.title !== 'Changed by mistake');
  await L.restoreRecoveryPoint(snap.id);
  const restored = useProject.getState().title === snap.title && L.useLibrary.getState().currentId === id;
  const kept = (await L.listRecoveryPoints()).some((p) => p.projectId === id && p.reason === 'Before restoring' && JSON.parse(p.payload).state.title === 'Changed by mistake');
  return { pass: restored && kept, restoredTitle: useProject.getState().title, keptChangedVersion: kept };
});

await check('project file: no video data, opens as a new project', async () => {
  const { useProject, partializeProject } = await import('/src/store/project.ts'); const { useMedia } = await import('/src/store/media.ts');
  const { buildProjectFile } = await import('/src/lib/projectFormat.ts'); const L = await import('/src/store/library.ts');
  const text = buildProjectFile(partializeProject(useProject.getState()), 10);
  const file = JSON.parse(text);
  const clean = file.mediaIncluded === false && file.media.length === 2 && !text.includes('blob:') && text.length < 200000;
  const count = (await L.listLibrary()).length; const original = L.useLibrary.getState().currentId;
  await L.openProjectFromFile(new File([text], 'smoke.isproj.json', { type: 'application/json' }));
  const s = useProject.getState();
  const opened = L.useLibrary.getState().currentId !== original && (await L.listLibrary()).length === count + 1 && s.clips.length === 2 && s.sequence.length === 2;
  const bad = await (async () => { const before = L.useLibrary.getState().currentId; await L.openProjectFromFile(new File([JSON.stringify({ ...file, schemaVersion: 99 })], 'x.json'));
    return L.useLibrary.getState().currentId === before && /newer version/.test(useMedia.getState().notice?.text ?? ''); })();
  return { pass: clean && opened && bad, clean, bytes: text.length, opened, newerFileRefused: bad };
});

await check('a newer-version project is refused and left untouched', async () => {
  const { useProject } = await import('/src/store/project.ts'); const L = await import('/src/store/library.ts');
  const { putProject, getProject } = await import('/src/lib/projectDb.ts'); const { flushSave } = await import('/src/lib/projectStorage.ts');
  const payload = JSON.stringify({ state: { title: 'From a newer build', clips: [], sequence: [], futureOnly: { x: 1 } }, version: 99 });
  await putProject({ id: 'smoke-newer', title: 'From a newer build', createdAt: 1, updatedAt: 1, version: 99, clipIds: [], clipCount: 0, thumbnail: '', duration: 0, payload });
  const back = L.useLibrary.getState().currentId;
  await L.openProject('smoke-newer');
  const lib = L.useLibrary.getState();
  useProject.getState().setTitle('Overwrite attempt'); await flushSave(); await new Promise((r) => setTimeout(r, 600)); await flushSave();
  const untouched = (await getProject('smoke-newer')).payload === payload;
  const banner = document.querySelector('[data-testid=read-only-banner]')?.dataset.reason;
  await L.openProject(back);
  return { pass: lib.readOnly && lib.readOnlyReason === 'newer' && untouched && banner === 'newer' && !L.useLibrary.getState().readOnly, readOnly: lib.readOnly, reason: lib.readOnlyReason, untouched, banner };
});

// A second tab on the same project: must open read-only and must not overwrite the first tab's saves.
{
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
  const ws2 = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws2.onopen = r));
  let id2 = 0; const pending2 = new Map();
  ws2.onmessage = (m) => { const msg = JSON.parse(m.data); if (msg.id && pending2.has(msg.id)) { pending2.get(msg.id)(msg); pending2.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') logs.push('EXC(tab 2) ' + (msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 300)); };
  const send2 = (method, params = {}) => new Promise((r) => { const i = ++id2; pending2.set(i, r); ws2.send(JSON.stringify({ id: i, method, params })); });
  await send2('Runtime.enable'); await sleep(4000);
  const firstId = (await evaluate(send, async () => (await import('/src/store/library.ts')).useLibrary.getState().currentId, []));
  const second = await evaluate(send2, async () => {
    const L = await import('/src/store/library.ts'); const { useProject } = await import('/src/store/project.ts');
    for (let i = 0; i < 50 && !L.useLibrary.getState().ready; i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 500));
    const lib = L.useLibrary.getState(); const banner = document.querySelector('[data-testid=read-only-banner]')?.dataset.reason;
    const status = document.querySelector('[data-testid=save-status]')?.textContent;
    useProject.getState().setTitle('Written by tab 2'); await new Promise((r) => setTimeout(r, 800));
    return { currentId: lib.currentId, readOnly: lib.readOnly, reason: lib.readOnlyReason, banner, status };
  }, []);
  const stored = await evaluate(send, async (id) => {
    const { getProject } = await import('/src/lib/projectDb.ts'); const { useProject } = await import('/src/store/project.ts');
    const { flushSave } = await import('/src/lib/projectStorage.ts'); await flushSave();
    return { title: (await getProject(id)).title, live: useProject.getState().title };
  }, [firstId]);
  record('second tab is read-only and cannot overwrite', { pass: second.currentId === firstId && second.readOnly && second.reason === 'other-tab' && second.banner === 'other-tab' && second.status === 'Read-only' && stored.title === stored.live && stored.title !== 'Written by tab 2', ...second, storedTitle: stored.title });
  ws2.close(); await fetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
}

// React Flow's dev-only notice about its hidden attribution (kept hidden by owner decision) is the only warning ignored.
const errs = logs.filter((l) => !/DevTools|Download the React DevTools/.test(l) && !/^warning React Flow: It seems like you are hiding the attribution/.test(l));
results.push({ label: 'console clean', pass: errs.length === 0 }); console.log((errs.length ? 'FAIL' : 'PASS') + ' console clean ' + JSON.stringify(errs.slice(0, 10)));
console.log(`\nRESULT ${results.filter((r) => r.pass).length}/${results.length} passed`);
await finish(results.every((r) => r.pass) ? 0 : 1);
