/**
 * Interface sounds for the choice buttons, synthesized with the Web Audio API — no audio files. A faint tick on
 * hover and a soft whoosh + two-note confirm on choose. Very quiet by design (they sit under the story's own
 * audio). On / off is a UI setting in its own localStorage key, never part of the project.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface UiSoundState {
  enabled: boolean;
  toggle: () => void;
}

export const useUiSound = create<UiSoundState>()(
  persist((set) => ({ enabled: true, toggle: () => set((s) => ({ enabled: !s.enabled })) }), {
    name: 'interactive-studio-ui-sound',
    storage: createJSONStorage(() => localStorage),
  }),
);

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let lastTick = 0;

/** Shared context, created lazily. Browsers keep it silent until the page has had a user gesture. */
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !useUiSound.getState().enabled) return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx.state === 'closed' ? null : ctx;
  } catch {
    return null;
  }
}

/** Short envelope: fast attack, exponential release (never to 0 — exponential ramps need a positive target). */
function envelope(g: GainNode, t: number, peak: number, attack: number, release: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
}

/** Hover: a 30 ms high, soft "tick" (throttled so sweeping across choices does not rattle). */
export function playTick() {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (now - lastTick < 0.06) return;
  lastTick = now;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(2400, now);
  osc.frequency.exponentialRampToValueAtTime(1600, now + 0.03);
  envelope(g, now, 0.035, 0.002, 0.03);
  osc.connect(g).connect(a.destination);
  osc.start(now);
  osc.stop(now + 0.05);
}

/** Choose: an airy band-passed noise sweep rising under two soft sine notes (a fifth apart). */
export function playConfirm() {
  const a = audio();
  if (!a) return;
  const now = a.currentTime;
  if (!noise || noise.sampleRate !== a.sampleRate) {
    noise = a.createBuffer(1, Math.floor(a.sampleRate * 0.4), a.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  // Whoosh
  const src = a.createBufferSource();
  src.buffer = noise;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(350, now);
  bp.frequency.exponentialRampToValueAtTime(2600, now + 0.28);
  const wg = a.createGain();
  envelope(wg, now, 0.05, 0.06, 0.26);
  src.connect(bp).connect(wg).connect(a.destination);
  src.start(now);
  src.stop(now + 0.4);
  // Confirm: two gentle notes
  [
    [660, 0.04],
    [990, 0.11],
  ].forEach(([f, at]) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    envelope(g, now + at, 0.03, 0.008, 0.22);
    o.connect(g).connect(a.destination);
    o.start(now + at);
    o.stop(now + at + 0.3);
  });
}
