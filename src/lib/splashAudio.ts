// Single-shot offline Web Audio brand intro chime/pad for the Dorar Warehouse splash screen.
// Zero external downloads — plays exactly once per app load and fades out cleanly.

const MUTE_KEY = 'dorar_splash_muted';

type AudioCtxCtor = typeof AudioContext;

let activeCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let stopTimer: number | null = null;
let activeNodes: AudioNode[] = [];
let activeOscs: OscillatorNode[] = [];
let isPlaying = false;
let hasStartedOnce = false;
let pendingStart: Promise<'playing' | 'blocked' | 'muted'> | null = null;

export function isSplashMuted(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSplashMuted(muted: boolean): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    }
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (activeCtx && activeCtx.state !== 'closed') return activeCtx;
  const win = window as unknown as {
    AudioContext?: AudioCtxCtor;
    webkitAudioContext?: AudioCtxCtor;
  };
  const Ctor = win.AudioContext || win.webkitAudioContext;
  if (!Ctor) return null;
  try {
    activeCtx = new Ctor();
    return activeCtx;
  } catch {
    return null;
  }
}

function cleanupActiveAudio(): void {
  if (stopTimer !== null) {
    window.clearTimeout(stopTimer);
    stopTimer = null;
  }
  for (const osc of activeOscs) {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // Already stopped
    }
  }
  for (const node of activeNodes) {
    try {
      node.disconnect();
    } catch {
      // Already disconnected
    }
  }
  activeOscs = [];
  activeNodes = [];
  masterGain = null;
  isPlaying = false;
}

function playSingleIntro(ctx: AudioContext, bus: AudioNode): void {
  const now = ctx.currentTime;
  const DURATION = 3.2;

  // Single warm Dmaj9 pad swell synced to the 3.4s splash morph
  const chord = [146.83, 220.0, 277.18, 329.63, 369.99];
  const chimeNotes = [587.33, 739.99, 880.0, 1318.51];

  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(640, now);
  padFilter.frequency.exponentialRampToValueAtTime(1250, now + DURATION * 0.45);
  padFilter.frequency.exponentialRampToValueAtTime(520, now + DURATION);
  padFilter.Q.setValueAtTime(0.7, now);

  const padGain = ctx.createGain();
  padGain.gain.setValueAtTime(0.0001, now);
  padGain.gain.linearRampToValueAtTime(0.08, now + 0.65);
  padGain.gain.linearRampToValueAtTime(0.055, now + DURATION * 0.68);
  padGain.gain.exponentialRampToValueAtTime(0.0001, now + DURATION);

  padFilter.connect(padGain);
  padGain.connect(bus);
  activeNodes.push(padFilter, padGain);

  chord.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.detune.setValueAtTime((i % 2 === 0 ? -1 : 1) * (3 + i), now);
    osc.connect(padFilter);
    osc.start(now);
    osc.stop(now + DURATION + 0.25);
    activeOscs.push(osc);
  });

  // Gentle warm sub-bass root
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(73.42, now);
  subGain.gain.setValueAtTime(0.0001, now);
  subGain.gain.linearRampToValueAtTime(0.08, now + 0.55);
  subGain.gain.exponentialRampToValueAtTime(0.0001, now + DURATION);
  sub.connect(subGain);
  subGain.connect(bus);
  sub.start(now);
  sub.stop(now + DURATION + 0.25);
  activeOscs.push(sub);
  activeNodes.push(subGain);

  // Delicate rising brand chime shimmer (plays once)
  chimeNotes.forEach((freq, i) => {
    const t0 = now + 0.22 + i * 0.48;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const noteGain = ctx.createGain();
    const overtoneGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, t0);

    noteGain.gain.setValueAtTime(0.0001, t0);
    noteGain.gain.linearRampToValueAtTime(0.036, t0 + 0.04);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.35);

    overtoneGain.gain.setValueAtTime(0.008, t0);

    osc.connect(noteGain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(noteGain);
    noteGain.connect(bus);

    osc.start(t0);
    overtone.start(t0);
    osc.stop(t0 + 1.5);
    overtone.stop(t0 + 1.5);

    activeOscs.push(osc, overtone);
    activeNodes.push(noteGain, overtoneGain);
  });

  // Auto-clean after single playback finishes (no looping)
  if (stopTimer !== null) window.clearTimeout(stopTimer);
  stopTimer = window.setTimeout(() => {
    cleanupActiveAudio();
  }, Math.ceil((DURATION + 1.0) * 1000));
}

export async function startSplashMusic(forceReplay = false): Promise<'playing' | 'blocked' | 'muted'> {
  if (isSplashMuted()) return 'muted';
  if (!forceReplay && hasStartedOnce) return isPlaying ? 'playing' : 'muted';
  if (pendingStart) return pendingStart;

  pendingStart = (async (): Promise<'playing' | 'blocked' | 'muted'> => {
    const ctx = getAudioContext();
    if (!ctx) return 'blocked';

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return 'blocked';
      }
    }

    if (ctx.state !== 'running') {
      return 'blocked';
    }

    if (!forceReplay && hasStartedOnce) return isPlaying ? 'playing' : 'muted';
    if (isPlaying) return 'playing';

    hasStartedOnce = true;
    cleanupActiveAudio();

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(0.88, now + 0.35);

    // Subtle ambient echo bus
    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.32, now);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(1600, now);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.24, now);
    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.25, now);

    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(1.0, now);

    dryBus.connect(master);
    dryBus.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayFilter.connect(wetGain);
    wetGain.connect(master);
    master.connect(ctx.destination);

    masterGain = master;
    activeNodes.push(master, dryBus, delay, delayFilter, delayFeedback, wetGain);
    isPlaying = true;

    playSingleIntro(ctx, dryBus);
    return 'playing';
  })();

  try {
    return await pendingStart;
  } finally {
    pendingStart = null;
  }
}

export function stopSplashMusic(fadeSeconds = 0.5): void {
  if (!isPlaying || !activeCtx || !masterGain) {
    cleanupActiveAudio();
    return;
  }
  const ctx = activeCtx;
  const gain = masterGain;
  const now = ctx.currentTime;
  try {
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
  } catch {
    // Ignore scheduling errors
  }
  if (stopTimer !== null) window.clearTimeout(stopTimer);
  stopTimer = window.setTimeout(() => {
    cleanupActiveAudio();
  }, Math.ceil((fadeSeconds + 0.15) * 1000));
}

export async function unlockAndPlaySplashMusic(forceReplay = false): Promise<boolean> {
  if (isSplashMuted()) return false;
  const status = await startSplashMusic(forceReplay);
  return status === 'playing';
}
