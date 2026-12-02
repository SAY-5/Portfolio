// Interface sounds, off until the visitor turns them on. Everything is
// synthesised with Web Audio: short, quiet tones, no audio files.

export type SoundName = 'tick' | 'step' | 'open';

type Voice = {
  wave: OscillatorType;
  // Frequency glides from `from` to `to` (Hz) over the note.
  from: number;
  to: number;
  seconds: number;
  // Peak gain, before the master volume.
  peak: number;
  // Start offset in seconds, for the second note of a pair.
  after?: number;
};

// tick: passing over a block. step: the showcase moving on. open: a page opening.
export const SOUNDS: Record<SoundName, readonly Voice[]> = {
  tick: [{ wave: 'sine', from: 1320, to: 990, seconds: 0.045, peak: 0.11 }],
  step: [{ wave: 'triangle', from: 196, to: 98, seconds: 0.16, peak: 0.16 }],
  open: [
    { wave: 'sine', from: 660, to: 660, seconds: 0.07, peak: 0.12 },
    { wave: 'sine', from: 990, to: 990, seconds: 0.11, peak: 0.12, after: 0.06 },
  ],
};

// Peaks land around -17 dBFS: present on laptop speakers, never loud.
const MASTER = 1;

// Schedules one sound on any audio context. Each note fades in over 4 ms and
// decays to silence, so nothing clicks at either end.
export function schedule(ctx: BaseAudioContext, out: AudioNode, name: SoundName, at: number): void {
  for (const voice of SOUNDS[name]) {
    const start = at + (voice.after ?? 0);
    const end = start + voice.seconds;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = voice.wave;
    osc.frequency.setValueAtTime(voice.from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, voice.to), end);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(voice.peak, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.gain.linearRampToValueAtTime(0, end + 0.01);
    osc.connect(gain).connect(out);
    osc.start(start);
    osc.stop(end + 0.02);
  }
}

let on = false;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let lastTick = 0;
const listeners = new Set<() => void>();

export function isSoundOn(): boolean {
  return on;
}

export function subscribeSound(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

// Must be called from a click or key press: browsers only start audio then.
export function setSoundOn(next: boolean): void {
  if (next === on) return;
  if (next) {
    try {
      ctx ??= new AudioContext();
      if (!master) {
        master = ctx.createGain();
        master.gain.value = MASTER;
        master.connect(ctx.destination);
      }
    } catch {
      // No audio on this device: stay off.
      return;
    }
    on = true;
    // The confirming note waits until the context is actually running.
    ctx.resume().then(
      () => play('open'),
      () => {},
    );
  } else {
    on = false;
    void ctx?.suspend();
  }
  listeners.forEach((notify) => notify());
}

export function play(name: SoundName): void {
  // A stalled context would queue every note and release them all at once.
  if (!on || !ctx || !master || document.hidden || ctx.state !== 'running') return;
  // Sweeping across many blocks should patter, not buzz.
  if (name === 'tick') {
    const now = performance.now();
    if (now - lastTick < 55) return;
    lastTick = now;
  }
  schedule(ctx, master, name, ctx.currentTime + 0.005);
}

// The audio device sleeps with the tab and wakes with it.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) void ctx.suspend();
    else ctx.resume().catch(() => {});
  });
}
