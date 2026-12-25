import { useSettings } from '../core/store';

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** A short gunshot made in code. Silent if the browser refuses sound. */
export function gunshot(): void {
  const { volume } = useSettings.getState();
  if (volume <= 0) return;
  try {
    context ??= new AudioContext();
    void context.resume().catch(() => undefined);
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate * 0.35, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 5;
    }
    const source = new AudioBufferSourceNode(context, { buffer: noise });
    source
      .connect(new BiquadFilterNode(context, { type: 'lowpass', frequency: 2400 }))
      .connect(new GainNode(context, { gain: volume * 0.6 }))
      .connect(context.destination);
    source.start();
  } catch {
    // Sound is a bonus.
  }
}
