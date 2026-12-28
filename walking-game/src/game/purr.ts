import { CONFIG } from './config';

const C = CONFIG.purr;

/** Synthesized purring: a loop of low rumbling pulses that swells with each breath. */
export class Purr {
  private context: AudioContext | null = null;
  private volume: GainNode | null = null;
  private playing = false;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend();
      else if (this.playing) void this.context?.resume();
    });
  }

  /** The first `true` must come from a key press or click, or the browser keeps audio muted. */
  setPlaying(playing: boolean): void {
    if (playing === this.playing) return;
    this.playing = playing;
    if (playing && !this.context) this.start();
    if (!this.context || !this.volume) return;
    if (playing) void this.context.resume();
    this.volume.gain.setTargetAtTime(playing ? C.volume : 0, this.context.currentTime, playing ? 0.4 : 0.12);
  }

  private start(): void {
    this.context = new AudioContext();
    this.volume = this.context.createGain();
    this.volume.gain.value = 0;
    this.volume.connect(this.context.destination);
    const source = this.context.createBufferSource();
    source.buffer = createPurrBuffer(this.context);
    source.loop = true;
    source.connect(this.volume);
    source.start();
  }
}

/** One full breath. Breath and pulse counts are whole numbers, so the loop has no seam. */
function createPurrBuffer(context: AudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.round(rate * C.breathSeconds);
  const buffer = context.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  const pulses = Math.round(C.pulsesPerSecond * C.breathSeconds);
  const smoothing = 1 - Math.exp((-2 * Math.PI * C.cutoffHz) / rate);
  let low = 0;
  let lower = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const pulse = (t * pulses) % 1;
    // Two low-pass steps turn noise into a soft rumble.
    low += (Math.random() * 2 - 1 - low) * smoothing;
    lower += (low - lower) * smoothing;
    const thump = Math.min(pulse * 12, 1) * Math.exp(-pulse * 5);
    const breath = 0.25 + 0.75 * Math.sin(Math.PI * ((t * 2) % 1)) * (t < 0.5 ? 1 : 0.7);
    data[i] = lower * thump * breath;
    peak = Math.max(peak, Math.abs(data[i]));
  }
  for (let i = 0; i < length; i++) data[i] /= peak;
  return buffer;
}
