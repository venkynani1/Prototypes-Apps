"use client";
/**
 * Original sound effects synthesised with the Web Audio API (no audio files,
 * nothing licensed). Every function is a no-op until the browser allows audio.
 */
let ctx: AudioContext | null = null;

export function unlockAudio() {
  if (typeof window === "undefined") return;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {}
}

export function audioReady() {
  return !!ctx && ctx.state === "running";
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.18, slideTo?: number) {
  if (!ctx) return;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  tick() {
    tone(880, 0, 0.12, "square", 0.08);
  },
  go() {
    tone(660, 0, 0.18, "square", 0.1);
    tone(990, 0.12, 0.35, "square", 0.1);
  },
  reveal() {
    tone(220, 0, 0.35, "sawtooth", 0.06, 880);
    tone(1320, 0.3, 0.25, "triangle", 0.12);
  },
  qualify() {
    [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.3, "triangle", 0.12));
  },
  drumroll() {
    for (let i = 0; i < 18; i++) tone(120 + (i % 2) * 10, i * 0.06, 0.05, "triangle", 0.06 + i * 0.004);
  },
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    const times = [0, 0.15, 0.3, 0.45, 0.75, 0.9];
    notes.forEach((f, i) => {
      tone(f, times[i], i === notes.length - 1 ? 1.2 : 0.28, "sawtooth", 0.07);
      tone(f / 2, times[i], i === notes.length - 1 ? 1.2 : 0.28, "triangle", 0.08);
    });
  },
};

export async function confettiBurst(kind: "small" | "champion" = "small") {
  const confetti = (await import("canvas-confetti")).default;
  const colors = kind === "champion" ? ["#f6c453", "#ffe7a3", "#22e6ff", "#a46bff", "#ffffff"] : ["#22e6ff", "#a46bff", "#ffe14d", "#39ff88"];
  if (kind === "small") {
    confetti({ particleCount: 120, spread: 90, origin: { y: 0.6 }, colors, disableForReducedMotion: true });
    return;
  }
  const end = Date.now() + 2200;
  const frame = () => {
    confetti({ particleCount: 7, angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors, disableForReducedMotion: true });
    confetti({ particleCount: 7, angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors, disableForReducedMotion: true });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  confetti({ particleCount: 220, spread: 140, startVelocity: 55, origin: { y: 0.45 }, colors, scalar: 1.2, disableForReducedMotion: true });
  frame();
}
