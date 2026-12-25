import { useSettings } from './store';

/**
 * Every sound is made in code, so there is no file to load and no licence to track.
 * Sound is a bonus: if the browser refuses it, the game carries on in silence.
 */

interface Loop {
  gain: GainNode;
  filter?: BiquadFilterNode;
}

interface Engine {
  context: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
}

let engine: Engine | null = null;
let failed = false;

function noiseBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(2, context.sampleRate * 4, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    // Pink noise, which sounds closer to rain than plain white noise.
    let [a, b, c] = [0, 0, 0];
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      a = 0.99765 * a + white * 0.099046;
      b = 0.963 * b + white * 0.2965164;
      c = 0.57 * c + white * 1.0526913;
      data[i] = (a + b + c + white * 0.1848) * 0.2;
    }
  }
  return buffer;
}

function start(): Engine | null {
  if (engine || failed) return engine;
  try {
    const context = new AudioContext();
    const master = new GainNode(context, { gain: useSettings.getState().volume });
    master.connect(new DynamicsCompressorNode(context, { threshold: -14, ratio: 5 })).connect(context.destination);
    engine = { context, master, noise: noiseBuffer(context) };
  } catch {
    failed = true;
  }
  return engine;
}

/** Browsers only allow sound that starts from a click, tap or key, so call this from one. */
export function unlockSound(): void {
  void start()?.context.resume().catch(() => undefined);
}

/** Runs `play` only when sound is allowed. */
function withSound(play: (e: Engine, now: number) => void): void {
  const e = engine;
  if (e?.context.state !== 'running') return;
  play(e, e.context.currentTime);
}

/** A soft two-note chime for the nearest point of interest. */
export function focusChime(pan: number, closeness: number): void {
  unlockSound();
  withSound(({ context, master }, now) => {
    const panner = new StereoPannerNode(context, { pan: Math.min(1, Math.max(-1, pan)) });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.linearRampToValueAtTime(0.05 + 0.13 * closeness, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    gain.connect(panner).connect(master);
    for (const [i, frequency] of [659, 988].entries()) {
      const note = new OscillatorNode(context, { type: 'sine', frequency });
      note.connect(gain);
      note.start(now + i * 0.08);
      note.stop(now + 1);
    }
  });
}

/** A short burst of filtered noise. */
function burst(frequency: number, q: number, volume: number, seconds: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
  withSound(({ context, master, noise }, now) => {
    const at = now + delay;
    const source = new AudioBufferSourceNode(context, { buffer: noise });
    const filter = new BiquadFilterNode(context, { type, frequency, Q: q });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(at, Math.random() * 3);
    source.stop(at + seconds + 0.05);
  });
}

/** One wet footstep. */
export function footstep(speed: number): void {
  const force = Math.min(1, speed / 5);
  burst(150 + Math.random() * 60, 0.8, 0.35 + 0.4 * force, 0.11, 'lowpass');
  burst(2400 + Math.random() * 900, 0.7, 0.035 + 0.05 * force, 0.13, 'bandpass', 0.02);
}

export function carDoor(): void {
  burst(110, 1, 1.1, 0.18, 'lowpass');
  burst(900, 2, 0.12, 0.06);
}

/** Static as a radio line opens. */
export function radioCrackle(): void {
  burst(1900, 1.4, 0.22, 0.16);
  burst(2600, 2.5, 0.12, 0.09, 'bandpass', 0.18);
}

/** A ship's horn somewhere out in the fog. */
function horn(): void {
  withSound(({ context, master }, now) => {
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.linearRampToValueAtTime(0.06, now + 0.6);
    gain.gain.setValueAtTime(0.06, now + 2.4);
    gain.gain.linearRampToValueAtTime(0, now + 4);
    const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 260 });
    filter.connect(gain).connect(new StereoPannerNode(context, { pan: Math.random() * 1.4 - 0.7 })).connect(master);
    for (const frequency of [87, 109.5]) {
      const note = new OscillatorNode(context, { type: 'sawtooth', frequency });
      note.connect(filter);
      note.start(now);
      note.stop(now + 4.1);
    }
  });
}

export interface Surroundings {
  /** 0 is silent. */
  rain: number;
  /** How close the open water is, from 0 to 1. */
  sea: number;
  inCar: boolean;
  /** Metres per second. */
  carSpeed: number;
  throttle: number;
  paused: boolean;
}

/** The steady layers: rain, rain on the car roof, sea and engine. Call `set` often and `stop` when leaving. */
export function startAmbience(): { set: (s: Surroundings) => void; stop: () => void } {
  let layers: { rain: Loop; patter: Loop; roof: Loop; sea: Loop; motor: Loop; road: Loop; notes: OscillatorNode[]; stop: () => void } | null = null;
  let nextHorn = 0;

  const build = ({ context, master, noise }: Engine) => {
    const sources: AudioScheduledSourceNode[] = [];
    const loop = (type: BiquadFilterType, frequency: number, rate: number): Loop => {
      const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true, playbackRate: rate });
      const filter = new BiquadFilterNode(context, { type, frequency });
      const gain = new GainNode(context, { gain: 0 });
      source.connect(filter).connect(gain).connect(master);
      source.start(0, Math.random() * 3);
      sources.push(source);
      return { gain, filter };
    };
    const motorFilter = new BiquadFilterNode(context, { type: 'lowpass', frequency: 220 });
    const motor = new GainNode(context, { gain: 0 });
    motorFilter.connect(motor).connect(master);
    const notes = [1, 1.5, 2.02].map(() => {
      const note = new OscillatorNode(context, { type: 'sawtooth', frequency: 40 });
      note.connect(motorFilter);
      note.start();
      sources.push(note);
      return note;
    });
    const sea = loop('lowpass', 380, 0.5);
    // Slow swells, so the water seems to lap at the posts.
    const swell = new OscillatorNode(context, { frequency: 0.17 });
    const depth = new GainNode(context, { gain: 130 });
    swell.connect(depth).connect(sea.filter!.frequency);
    swell.start();
    sources.push(swell);
    return {
      rain: loop('lowpass', 5200, 1),
      patter: loop('highpass', 3600, 1.3),
      roof: loop('bandpass', 520, 0.8),
      road: loop('lowpass', 420, 0.7),
      sea,
      motor: { gain: motor, filter: motorFilter },
      notes,
      stop: () => sources.forEach((s) => s.stop()),
    };
  };

  return {
    set(s) {
      withSound((e, now) => {
        layers ??= build(e);
        const to = (p: AudioParam, value: number, ease = 0.15) => p.setTargetAtTime(value, now, ease);
        const l = layers;
        to(e.master.gain, useSettings.getState().volume * (s.paused ? 0.35 : 1));
        const outside = s.inCar ? 0.45 : 1;
        to(l.rain.gain.gain, 0.2 * s.rain * outside);
        to(l.rain.filter!.frequency, s.inCar ? 1100 : 5200);
        to(l.patter.gain.gain, 0.075 * s.rain * (s.inCar ? 0.12 : 1));
        to(l.roof.gain.gain, s.inCar ? 0.24 * s.rain : 0);
        to(l.sea.gain.gain, 0.5 * s.sea * outside);
        const speed = Math.abs(s.carSpeed);
        // Drops back in pitch as it changes gear.
        const gear = speed < 6 ? speed / 6 : speed < 11.5 ? (speed - 3.2) / 8.3 : (speed - 5) / 12;
        const revs = 34 + 62 * gear + 8 * Math.max(0, s.throttle);
        l.notes.forEach((n, i) => to(n.frequency, revs * [1, 1.5, 2.02][i]!, 0.09));
        to(l.motor.filter!.frequency, 170 + 330 * gear + 260 * Math.max(0, s.throttle));
        to(l.motor.gain.gain, s.inCar && !s.paused ? 0.075 + 0.05 * Math.max(0, s.throttle) : 0, 0.1);
        to(l.road.gain.gain, s.inCar && !s.paused ? Math.min(0.3, speed * 0.019) : 0);
        if (s.sea > 0 && !s.paused) {
          nextHorn ||= now + 12;
          if (now > nextHorn) {
            horn();
            nextHorn = now + 35 + Math.random() * 40;
          }
        }
      });
    },
    stop() {
      layers?.stop();
      layers = null;
    },
  };
}
