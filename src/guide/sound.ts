let ctx: AudioContext | undefined;
const NOTES = { tap: [[880, 0, 0.05]], done: [[659.25, 0, 0.09], [987.77, 0.09, 0.16]], end: [[523.25, 0, 0.16], [659.25, 0.14, 0.16], [783.99, 0.28, 0.4]] } as const;
/** Quiet tones made on the spot. Off until the person turns them on. */
export function tone(kind: keyof typeof NOTES): void {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    for (const [f, at, len] of NOTES[kind]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.12);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.2);
    }
  } catch { /* no sound on this device */ }
}
