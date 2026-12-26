// Browser smoke test — no packages. Drives a headless Edge / Chrome over the DevTools protocol (Node's
// built-in WebSocket + fetch) against a running Vite dev server, in a throwaway profile, so it never
// touches your own project data.
//
// Checks: a pre-library (localStorage) project is imported and its key left byte-for-byte · empty state ·
// import of two generated clips · Editor Link to dropdown · multi-link list 1–4 + renumbering · Link Settings popover · edge-grip trim under a crossfade · Trim Mode (no one-click cut, drag, Cancel, Apply) · Choice Design Studio · branching Preview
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

await check('Editor Link to: links clip 1 to clip 2 (never to itself, never twice)', async () => {
  const { useProject } = await import('/src/store/project.ts');
  const st = useProject.getState(); const [a, b] = st.clips; st.setActiveClip(a.id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(300);
  const noFlowTab = ![...document.querySelectorAll('header button, nav button')].some((x) => /Story Flow/.test(x.textContent));
  document.querySelector('[data-testid=editor-link-target]')?.click(); await sleep(200);
  const opts = () => [...document.querySelectorAll('[data-testid=editor-link-option]')];
  const options = opts().map((o) => o.textContent.trim());
  const unnumbered = !opts()[0]?.dataset.number; // not linked yet: no number
  opts().find((o) => o.textContent.includes(b.name))?.click(); await sleep(300);
  const linkedMark = opts()[0]?.dataset.linked === 'true' && opts()[0]?.getAttribute('aria-disabled') === 'true' && opts()[0]?.dataset.number === '1';
  opts()[0]?.click(); await sleep(200); // already linked: no second link
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(200);
  const ch = useProject.getState().clips[0].choices;
  const summary = [...document.querySelectorAll('[data-testid=choices-summary] li')].map((li) => `${li.dataset.number}:${li.dataset.target}`).join(',');
  const value = document.querySelector('[data-testid=editor-link-value]')?.textContent ?? '';
  const thumbs = [...document.querySelectorAll('[data-testid=link-thumb]')].map((t) => [t.getAttribute('data-target'), t.getAttribute('data-number')]);
  return { pass: noFlowTab && options.length === 1 && options[0].includes(b.name) && unnumbered && !options.some((o) => o.includes(a.name)) && linkedMark && ch.length === 1 && ch[0].targetClipId === b.id && summary === `1:${b.id}` && value === '1 linked' && thumbs.length === 1 && thumbs[0][0] === b.id && thumbs[0][1] === '1',
    noFlowTab, options, unnumbered, linkedMark, links: ch.length, summary, value, thumbs };
});

await check('multi-link: several links stack 1, 2, 3, 4, renumber after a removal, and Link to / Leads to / Inspector show the same numbers', async () => {
  const { useProject, MAX_CHOICES } = await import('/src/store/project.ts');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = useProject.getState(); const a = st.clips[0]; const b = st.clips[1];
  // Three extra (offline) clips just for linking; removed again below, so later checks see the original project.
  const extra = ['x1', 'x2', 'x3'].map((n) => ({ ...st.clips[1], id: `smoke-${n}`, name: `Extra ${n}`, fileName: `${n}.mp4`, choices: [] }));
  for (const c of extra) useProject.getState().addClip(c);
  useProject.getState().setActiveClip(a.id); await sleep(300);
  const pick = async (id) => { document.querySelector('[data-testid=editor-link-target]')?.click(); await sleep(150);
    const name = useProject.getState().clips.find((c) => c.id === id).name;
    [...document.querySelectorAll('[data-testid=editor-link-option]')].find((o) => o.textContent.includes(name))?.click(); await sleep(150);
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(150); };
  for (const id of ['smoke-x3', 'smoke-x1', 'smoke-x2']) await pick(id);
  const list = () => [...document.querySelectorAll('[data-testid=link-thumb]')].map((t) => `${t.querySelector('[data-testid=link-thumb-number]').textContent}:${t.getAttribute('data-target')}`);
  const inspector = () => [...document.querySelectorAll('[data-testid=choices-summary] li')].map((li) => `${li.dataset.number}:${li.dataset.target}`);
  const menu = () => [...document.querySelectorAll('[data-testid=editor-link-option][data-number]')].map((o) => `${o.querySelector('[data-testid=link-badge]')?.textContent}:${o.dataset.target}`);
  const four = list();
  document.querySelector('[data-testid=editor-link-target]')?.click(); await sleep(150);
  const fullNote = /of \d+ links/.test(document.querySelector('[data-testid=editor-link-menu]')?.textContent ?? '');
  const menuFour = menu(); const inspFour = inspector();
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await sleep(150);
  document.querySelectorAll('[data-testid=link-thumb-unlink]')[1]?.click(); await sleep(300); // remove link 2 (x3)
  const three = list();
  document.querySelector('[data-testid=editor-link-target]')?.click(); await sleep(150);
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
