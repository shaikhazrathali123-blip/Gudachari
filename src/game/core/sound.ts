import places from './soundClips.json';
import { useSettings } from './store';

/**
 * Real recordings, packed into one file by audio/make_sounds.py, plus a few sounds made in code.
 * Sound is a bonus: if the browser refuses it, the game carries on in silence.
 */
const FILE = '/assets/sounds.mp3';

type LoopName = keyof typeof places.loops;
type ShotName = keyof typeof places.shots;

interface Loop {
  gain: GainNode;
  filter: BiquadFilterNode;
  sources: AudioBufferSourceNode[];
}

interface Engine {
  context: AudioContext;
  master: GainNode;
  noise: AudioBuffer;
  /** Every recording. Missing until the file has arrived. */
  clips: AudioBuffer | null;
  /** Seconds of silence this browser added to the start of the file. */
  shift: number;
  /** Anything sent here also comes back as a soft echo. */
  room: AudioNode;
}

let engine: Engine | null = null;
let failed = false;
let file: Promise<ArrayBuffer | null> | null = null;
let ready: Promise<void> = Promise.resolve();

/** Starts fetching the recordings, so they are there by the first click. */
export function fetchSounds(): void {
  file ??= fetch(FILE)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
}

async function loadClips(e: Engine): Promise<void> {
  fetchSounds();
  try {
    const data = await file;
    if (!data) throw new Error('The sound file did not arrive');
    const clips = await e.context.decodeAudioData(data);
    // The file opens with a click, which shows where its own time starts.
    const start = clips.getChannelData(0).subarray(0, Math.floor(clips.sampleRate * 0.2));
    const click = start.findIndex((v) => Math.abs(v) > 0.4);
    e.shift = click < 0 ? 0 : click / clips.sampleRate - places.mark;
    e.clips = clips;
  } catch (error) {
    file = null;
    console.error('The recordings could not be loaded', error);
  }
}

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

/** The echo of a large, wet, open place. */
function echoBuffer(context: AudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 1.8);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let soft = 0;
    for (let i = 0; i < length; i++) {
      soft += ((Math.random() * 2 - 1) - soft) * 0.35;
      data[i] = soft * (1 - i / length) ** 3.2;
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
    const room = new GainNode(context, { gain: 0.5 });
    room.connect(new ConvolverNode(context, { buffer: echoBuffer(context) })).connect(master);
    engine = { context, master, noise: noiseBuffer(context), clips: null, shift: 0, room };
    ready = loadClips(engine);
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

interface Shot {
  /** 1 is the recording as it was. Lower is slower and deeper. */
  rate?: number;
  /** Seconds from now. */
  delay?: number;
  pan?: number;
  /** How much of it also echoes off the surroundings. */
  echo?: number;
  /** Everything above this many hertz is softened, as if far away. */
  far?: number;
  /** Which recording, when there are several. Otherwise any but the last one played. */
  take?: number;
  /** Fades out after this many seconds. */
  seconds?: number;
}

const lastTake = new Map<ShotName, number>();

/** Plays one recording. */
function shotIn(e: Engine, now: number, name: ShotName, volume: number, o: Shot = {}): void {
  if (!e.clips) return;
  const takes = places.shots[name];
  let take = o.take ?? Math.floor(Math.random() * takes.length);
  if (o.take === undefined && takes.length > 1 && take === lastTake.get(name)) take = (take + 1) % takes.length;
  lastTake.set(name, take);
  const [from, length] = takes[take] as [number, number];
  const at = now + (o.delay ?? 0);
  const { context } = e;
  const source = new AudioBufferSourceNode(context, { buffer: e.clips, playbackRate: o.rate ?? 1 });
  const gain = new GainNode(context, { gain: volume });
  let end: AudioNode = source;
  if (o.far) end = end.connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: o.far, Q: 0.5 }));
  end = end.connect(gain);
  if (o.pan) end = end.connect(new StereoPannerNode(context, { pan: o.pan }));
  end.connect(e.master);
  if (o.echo) end.connect(new GainNode(context, { gain: o.echo })).connect(e.room);
  if (o.seconds) gain.gain.setTargetAtTime(0, at + o.seconds * 0.6, o.seconds * 0.13);
  source.start(at, from + e.shift, length);
}

function shot(name: ShotName, volume: number, o?: Shot): void {
  withSound((e, now) => shotIn(e, now, name, volume, o));
}

/** The piano's recorded notes, in hertz and in the order of the takes. */
const PIANO = [261.6, 293.7, 329.6, 391, 440];

/** A piano note. Notes are played from the nearest recording above, because a slowed piano is dark and soft. */
function pianoIn(e: Engine, now: number, frequency: number, volume: number, o: Shot = {}): void {
  const above = PIANO.findIndex((f) => f >= frequency * 0.99);
  const take = above < 0 ? PIANO.length - 1 : above;
  shotIn(e, now, 'piano', volume, { echo: 0.9, far: 2400, ...o, take, rate: frequency / PIANO[take]! });
}

function piano(frequency: number, volume: number, o?: Shot): void {
  withSound((e, now) => pianoIn(e, now, frequency, volume, o));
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

const vary = (value: number, by: number) => value * (1 + (Math.random() * 2 - 1) * by);

export type Ground = 'wood' | 'road';
let leftFoot = false;

/** One footstep, from a different recording than the last. A wet road adds a small splash. */
export function footstep(speed: number, ground: Ground): void {
  const fast = Math.min(1, speed / 5);
  const force = 0.5 + 0.5 * fast;
  // The two feet are never quite alike, nor in quite the same place.
  leftFoot = !leftFoot;
  const o = { rate: vary(leftFoot ? 0.96 : 1.02, 0.03), pan: leftFoot ? -0.08 : 0.08, echo: 0.12 };
  if (ground === 'wood') {
    if (fast > 0.6) shot('bootRun', vary(1.5, 0.12) * force, o);
    else shot('boot', vary(1.15, 0.12) * force, o);
  } else {
    shot('concrete', vary(1.15, 0.12) * force, { ...o, rate: o.rate * 0.88 });
    shot('wet', vary(0.24, 0.25) * force, { ...o, rate: vary(1, 0.08), far: 5000 });
  }
}

/** Opens, swings shut, and the engine turns over if somebody got in. */
export function carDoor(gettingIn: boolean): void {
  shot('doorOpen', 0.4, { echo: 0.1 });
  shot('doorClose', 0.75, { delay: 0.75, take: 0, echo: 0.15 });
  if (gettingIn) shot('carStart', 1, { delay: 1.15 });
}

/** The click and short hiss of a radio line opening. */
export function radioCrackle(): void {
  burst(1500, 6, 1.4, 0.03);
  burst(1700, 2.2, 0.4, 0.2, 'bandpass', 0.03);
  burst(1300, 6, 0.8, 0.03, 'bandpass', 0.24);
}

/** A press on any button. */
export function tap(): void {
  shot('tap', 0.4);
}

/** Something that clicks into its place. */
export function latch(): void {
  shot('latch', 0.8, { echo: 0.2 });
}

/** The hand of a watch passing a mark, with a little of the sea behind it. */
export function tick(): void {
  shot('tap', 0.3, { rate: vary(1.7, 0.04) });
  shot('slosh', 0.1, { rate: 0.55, far: 900, seconds: 0.5 });
}

/** What is heard while the night is rebuilt. It is far away, because it is only a thought. */
export function nightSound(sound: 'water' | 'rope' | 'beat' | 'steps' | 'fall'): void {
  const soft = { echo: 0.9, far: 1600 };
  if (sound === 'water') shot('slosh', 0.7, { ...soft, rate: 0.75 });
  else if (sound === 'rope') shot('pulley', 0.6, { ...soft, rate: 0.8 });
  else if (sound === 'beat') shot('knock', 0.45, { ...soft, rate: vary(0.55, 0.05) });
  else if (sound === 'steps') shot('boot', 0.6, soft);
  else shot('fall', 0.6, soft);
}

/** Paper on a table: the board, the map, a page. */
export function paper(): void {
  shot('paper', 0.6, { rate: vary(1, 0.05) });
}

/** Something found: the camera clicks, and a low note hangs in the air. */
export function found(): void {
  shot('shutter', 0.3, { echo: 0.1 });
  piano(146.8, 0.2, { delay: 0.22 });
  piano(220, 0.13, { delay: 0.5, pan: 0.2 });
}

/** Two pieces of evidence that belong together. */
export function solved(): void {
  shot('boom', 0.22, { far: 300, seconds: 3 });
  for (const [i, f] of [110, 164.8, 220, 277.2].entries()) piano(f, 0.2 - i * 0.02, { delay: i * 0.17, pan: i * 0.2 - 0.3 });
}

/** A link, or a proof, that leads nowhere. */
export function mistake(): void {
  shot('pizzicato', 0.4, { rate: 0.7, echo: 0.4 });
  piano(155.6, 0.24, { delay: 0.02 });
  piano(164.8, 0.2, { delay: 0.02 });
}

/** The next thing to do. */
export function objective(): void {
  piano(164.8, 0.26);
  piano(246.9, 0.2, { delay: 0.28, pan: 0.15 });
}

export function shove(): void {
  shot('cloth', 0.6);
  shot('fall', 0.65, { delay: 0.07, echo: 0.1 });
}

/** The ratchet of handcuffs, one wrist and then the other. */
export function cuffs(): void {
  shot('chain', 0.16);
  shot('ratchet', 0.5, { delay: 0.18, echo: 0.15 });
  shot('ratchet', 0.45, { delay: 0.72, rate: 1.06, echo: 0.15 });
}

/** A real 9 mm pistol, and its echo off the buildings. */
export function gunshot(): void {
  shot('gun', 1.1, { rate: vary(0.94, 0.03), echo: 0.7 });
  shot('gun', 0.12, { delay: 0.38, rate: 0.8, far: 700, pan: 0.5 });
}

/** Metal hitting something. `force` is from 0 to 1. A scrape is one knock, and a real crash is two cars. */
export function crash(force: number): void {
  const f = Math.min(1, force);
  shot('knock', 0.3 + 0.4 * f, { rate: vary(0.75, 0.1), echo: 0.1 });
  if (f < 0.25) return;
  shot('crash', 0.4 + 0.75 * f, { rate: vary(0.96, 0.05), echo: 0.25 });
  if (f > 0.45) shot('glass', 0.5 * f, { delay: 0.06, rate: vary(0.95, 0.06), echo: 0.15 });
}

/** Things far out over the water, each heard now and then. */
function farOff(sea: number): void {
  const pan = Math.random() * 1.4 - 0.7;
  if (Math.random() < 0.4) shot('horn', 0.12 * sea, { rate: 0.72, far: 500, pan, echo: 1.2 });
  // A bell on a buoy, rocked by the swell.
  else for (const [delay, level] of [[0, 1], [1.7, 0.55], [2.9, 0.3]] as const) shot('bell', 0.07 * sea * level, { rate: 0.42, delay, pan, far: 1800, echo: 1 });
}

export interface Surroundings {
  /** 0 is silent. */
  rain: number;
  /** How close the open water is, from 0 to 1. */
  sea: number;
  /** The hum of the city, from 0 to 1. */
  city: number;
  inCar: boolean;
  /** Metres per second. */
  carSpeed: number;
  throttle: number;
  /** Tyres sliding, from 0 to 1. */
  skid: number;
  paused: boolean;
}

/** The steady layers: rain, rain on the car roof, sea, city and engine. Call `set` often and `stop` when leaving. */
export function startAmbience(): { set: (s: Surroundings) => void; stop: () => void } {
  let layers: ReturnType<typeof build> | null = null;
  // The next time, in seconds, for each sound that comes now and then.
  const next = { far: 0, slosh: 0, thunder: 0 };

  const build = (e: Engine) => ({
    rain: loopIn(e, 'rain', 2600, true),
    roof: loopIn(e, 'carRain', 3200, true),
    sea: loopIn(e, 'sea', 3000, true),
    city: loopIn(e, 'city', 1600, true),
    skid: loopIn(e, 'skid', 5000, false),
    idle: loopIn(e, 'idle', 900, false),
    revs: loopIn(e, 'revs', 900, false),
    motor: loopIn(e, 'motor', 400, false),
    road: noiseLoop(e, 420),
  });

  return {
    set(s) {
      withSound((e, now) => {
        const to = (p: AudioParam, value: number, ease = 0.15) => p.setTargetAtTime(value, now, ease);
        to(e.master.gain, useSettings.getState().volume * (s.paused ? 0.35 : 1));
        if (!e.clips) return;
        const l = (layers ??= build(e));
        const outside = s.inCar ? 0.3 : 1;
        // Half way along its slider, the rain is as loud as it was designed to be.
        const rain = s.rain * useSettings.getState().rain * 2;
        to(l.rain.gain.gain, 0.13 * rain * (s.inCar ? 0.2 : 1), 0.4);
        // Harder rain is brighter, and through the car's glass it is dull.
        to(l.rain.filter.frequency, s.inCar ? 700 : 1500 + 1600 * s.rain, 0.6);
        to(l.roof.gain.gain, s.inCar ? 0.3 * rain : 0, 0.3);
        to(l.sea.gain.gain, 0.32 * s.sea * outside, 0.4);
        to(l.city.gain.gain, 0.24 * s.city * outside, 0.6);
        to(l.skid.gain.gain, s.paused ? 0 : 0.75 * s.skid, 0.06);

        const speed = Math.abs(s.carSpeed);
        const push = Math.max(0, s.throttle);
        // Drops back in pitch as it changes gear.
        const gear = speed < 6 ? speed / 6 : speed < 11.5 ? (speed - 3.2) / 8.3 : (speed - 5) / 12;
        const revs = 28 + 52 * gear + 8 * push;
        // The recordings turn over at 28 and 67 times a second. One gives way to the other as the engine speeds up.
        const high = Math.min(1, Math.max(0, (revs - 36) / 22));
        const on = s.inCar && !s.paused ? 0.75 + 0.25 * push : 0;
        for (const [part, own, level] of [[l.idle, 28.3, 0.9 * Math.sqrt(1 - high)], [l.revs, 67.3, 0.9 * Math.sqrt(high)], [l.motor, 28.3, 0.5 + 0.25 * push]] as const) {
          for (const source of part.sources) to(source.playbackRate, revs / own, 0.09);
          to(part.gain.gain, level * on, 0.1);
        }
        to(l.motor.filter.frequency, 380 + 500 * gear + 500 * push);
        to(l.road.gain.gain, s.inCar && !s.paused ? Math.min(0.3, speed * 0.019) : 0);

        if (s.paused) return;
        const due = (key: keyof typeof next, first: number, least: number, more: number) => {
          next[key] ||= now + first;
          if (now < next[key]) return false;
          next[key] = now + least + Math.random() * more;
          return true;
        };
        if (s.sea > 0 && due('far', 12, 35, 40)) farOff(outside);
        // Water slapping the posts, close by.
        if (s.sea > 0.6 && !s.inCar && due('slosh', 3, 5, 7)) shot('slosh', 0.3 * s.sea, { pan: Math.random() * 1.4 - 0.7, rate: vary(0.95, 0.06), echo: 0.2 });
        if (s.rain > 0.6 && due('thunder', 25, 70, 80)) shot('thunder', 0.5 * Math.min(1, rain) * (s.inCar ? 0.6 : 1), { far: 900, pan: Math.random() - 0.5, echo: 0.3 });
      });
    },
    stop() {
      for (const l of Object.values(layers ?? {})) for (const source of l.sources) source.stop();
      layers = null;
    },
  };
}

/** A recording that never ends, at no volume yet. When `wide`, two copies on either side hide that it repeats. */
function loopIn(e: Engine, name: LoopName, frequency: number, wide: boolean, out: AudioNode = e.master): Loop {
  const { context } = e;
  const [from, length] = places.loops[name] as [number, number];
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency, Q: 0.5 });
  const gain = new GainNode(context, { gain: 0 });
  filter.connect(gain).connect(out);
  const loopStart = from + e.shift;
  const sources = (wide ? [-1, 1] : [0]).map((side) => {
    const source = new AudioBufferSourceNode(context, { buffer: e.clips, loop: true, loopStart, loopEnd: loopStart + length, playbackRate: 1 + 0.03 * side });
    if (side) source.connect(new GainNode(context, { gain: 0.8 })).connect(new StereoPannerNode(context, { pan: 0.8 * side })).connect(filter);
    else source.connect(filter);
    source.start(0, loopStart + length * (side > 0 ? 0.55 : 0.05));
    return source;
  });
  return { gain, filter, sources };
}

/** Tyres on a wet road. */
function noiseLoop({ context, noise, master }: Engine, frequency: number): Loop {
  const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true, playbackRate: 0.7 });
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency });
  const gain = new GainNode(context, { gain: 0 });
  source.connect(filter).connect(gain).connect(master);
  source.start();
  return { gain, filter, sources: [source] };
}

/** While this is on, the rain, the sea and the car cannot be heard. */
export const hush = { on: false };

export type Cue = 'drip' | 'intercom' | 'gate' | 'flood' | 'music' | 'closer';

/** Plays a scene sound that lasts `seconds`. Returns a function that ends it early. */
export function playCue(cue: Cue, seconds: number): () => void {
  let out: GainNode | null = null;
  let over = false;
  const asked = performance.now();
  const begin = () => {
    const e = engine;
    const late = (performance.now() - asked) / 1000;
    if (!e || over || out) return;
    out = new GainNode(e.context, { gain: 1 });
    out.connect(e.master);
    try {
      CUES[cue]({ ...e, master: out }, e.context.currentTime + 0.05, Math.max(1, seconds - late));
    } catch (error) {
      console.error('A sound could not be played', error);
    }
  };
  // A page's first sound needs a moment after the first click, and the recordings may still be on their way.
  if (engine?.context.state === 'running' && engine.clips) begin();
  else void start()?.context.resume().then(() => Promise.race([ready, new Promise((r) => setTimeout(r, 2500))])).then(begin, () => undefined);
  return () => {
    over = true;
    if (!out || !engine) return;
    const gain = out;
    gain.gain.setTargetAtTime(0, engine.context.currentTime, 0.08);
    setTimeout(() => gain.disconnect(), 600);
  };
}

/** Rises to `volume`, stays, and falls away before `to`. */
function swell(context: AudioContext, from: number, to: number, volume: number, rise: number, fall: number): GainNode {
  const gain = new GainNode(context, { gain: 0 });
  gain.gain.setValueAtTime(0, from);
  gain.gain.linearRampToValueAtTime(volume, from + rise);
  gain.gain.setValueAtTime(volume, Math.max(from + rise, to - fall));
  gain.gain.linearRampToValueAtTime(0, to);
  return gain;
}

function noiseThrough({ context, noise }: Engine, from: number, to: number, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
  const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
  const filter = new BiquadFilterNode(context, { type, frequency, Q: q });
  source.connect(filter);
  source.start(from, Math.random() * 3);
  source.stop(to + 0.1);
  return filter;
}

function tone({ context }: Engine, from: number, to: number, type: OscillatorType, frequency: number): OscillatorNode {
  const note = new OscillatorNode(context, { type, frequency });
  note.start(from);
  note.stop(to + 0.05);
  return note;
}

/** One drop of water, with the long echo of a tunnel. */
function drop(e: Engine, at: number, volume: number): void {
  shotIn(e, at, 'drip', volume, { rate: vary(0.85, 0.12), pan: Math.random() * 1.2 - 0.6, echo: 1.6 });
}

const CUES: Record<Cue, (e: Engine, from: number, seconds: number) => void> = {
  drip(e, from, seconds) {
    for (let t = 0.4; t < seconds - 0.4; t += 0.75 + Math.random() * 0.5) drop(e, from + t, 0.4);
  },
  /** A calm voice through an old speaker. The words are in the subtitles. */
  intercom(e, from, seconds) {
    const to = from + seconds - 0.3;
    noiseThrough(e, from, to, 'bandpass', 2300, 1.2).connect(swell(e.context, from, to, 0.05, 0.05, 0.1)).connect(e.master);
    const voice = new GainNode(e.context, { gain: 0 });
    const mouth = new BiquadFilterNode(e.context, { type: 'bandpass', frequency: 700, Q: 2.5 });
    const note = tone(e, from, to, 'sawtooth', 205);
    for (let t = from + 0.45; t < to - 0.5; ) {
      const length = 0.11 + Math.random() * 0.1;
      voice.gain.setValueAtTime(0, t);
      voice.gain.linearRampToValueAtTime(0.13 + Math.random() * 0.07, t + 0.03);
      voice.gain.linearRampToValueAtTime(0, t + length);
      mouth.frequency.setValueAtTime(450 + Math.random() * 900, t);
      note.frequency.setValueAtTime(190 + Math.random() * 28, t);
      t += length + (Math.random() < 0.18 ? 0.3 : 0.03);
    }
    note.connect(mouth).connect(voice).connect(e.master);
  },
  /** Something heavy, moving slowly on a steel track, until it locks. */
  gate(e, from, seconds) {
    const to = from + seconds;
    const level = swell(e.context, from, to, 0.5, 0.4, 0.5);
    level.connect(e.master);
    noiseThrough(e, from, to, 'lowpass', 180).connect(level);
    if (!e.clips) return;
    const hinge = loopIn(e, 'hinge', 1400, false, level);
    hinge.gain.gain.value = 1.4;
    const [source] = hinge.sources;
    source!.playbackRate.setValueAtTime(0.42, from);
    source!.playbackRate.linearRampToValueAtTime(0.3, to);
    source!.stop(to + 0.1);
    for (let t = 0.3; t < seconds - 0.8; t += 0.62) shotIn(e, from + t, 'pulley', 0.16, { rate: 0.6, echo: 0.5 });
    shotIn(e, to - 0.7, 'latch', 0.7, { rate: 0.7, echo: 1 });
  },
  /** Water coming down the tunnel: a rumble, then a roar. */
  flood(e, from, seconds) {
    const to = from + seconds;
    const gain = new GainNode(e.context, { gain: 0.03 });
    gain.gain.setValueAtTime(0.03, from);
    gain.gain.exponentialRampToValueAtTime(1.6, to - 0.15);
    // Cut, not faded.
    gain.gain.linearRampToValueAtTime(0, to - 0.1);
    gain.connect(e.master);
    noiseThrough(e, from, to, 'lowpass', 160).connect(gain);
    if (!e.clips) return;
    for (const [name, first, last] of [['canal', 260, 2500], ['torrent', 180, 7000]] as const) {
      const water = loopIn(e, name, first, true, gain);
      water.gain.gain.value = 1;
      water.filter.frequency.setValueAtTime(first, from);
      water.filter.frequency.exponentialRampToValueAtTime(last, to - 0.4);
      for (const source of water.sources) source.stop(to + 0.1);
    }
  },
  /** A slow piano and plucked cello for the end of a case. */
  music(e, from, seconds) {
    const chords = [[110, 164.8, 220, 261.6], [87.3, 130.8, 174.6, 261.6], [130.8, 164.8, 196, 329.6], [98, 146.8, 196, 293.7]];
    const bar = 5.4;
    const soft = new BiquadFilterNode(e.context, { type: 'lowpass', frequency: 700 });
    soft.connect(e.master);
    for (let i = 0; i * bar < seconds; i++) {
      const chord = chords[i % chords.length]!;
      const at = from + i * bar;
      const pad = swell(e.context, at, at + bar + 1.2, 0.016, 1.6, 2.2);
      pad.connect(soft);
      for (const f of chord) for (const off of [0.997, 1.003]) tone(e, at, at + bar + 1.2, 'triangle', f * off).connect(pad);
      shotIn(e, at, 'pizzicato', 0.2, { rate: chord[0]! / 146.8, echo: 0.8 });
      for (const [n, pick] of [3, 2, 1, 2].entries()) pianoIn(e, at + n * (bar / 4) + 0.02 * Math.random(), chord[pick]!, 0.24 - 0.03 * n, { pan: 0.15 * (n - 1.5) });
    }
  },
  /** Wet steps that come nearer. */
  closer(e, from, seconds) {
    for (let t = 0.2; t < seconds - 0.2; ) {
      const near = t / seconds;
      const at = from + t;
      const o = { far: 400 + 3500 * near * near, echo: 1.3 - near };
      shotIn(e, at, 'concrete', 0.12 + 0.75 * near * near, { ...o, rate: 0.72 });
      shotIn(e, at + 0.03, 'wet', 0.06 + 0.35 * near * near, { ...o, rate: 0.8 });
      drop(e, at + 0.3, 0.05 + 0.1 * near);
      t += 1.15 - 0.35 * near;
    }
  },
};
