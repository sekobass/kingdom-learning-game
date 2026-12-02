let context;
let lastMusic = -1;
const melody = [
  261.6, 329.6, 392, 440, 392, 329.6, 293.7, 329.6, 349.2, 440, 523.3, 440, 392,
  329.6, 293.7, 261.6,
];
function note(pitch, length, volume, offset = 0) {
  if (context?.state !== "running") return;
  const osc = context.createOscillator(),
    amp = context.createGain(),
    t = context.currentTime + offset;
  osc.type = "triangle";
  osc.frequency.value = pitch;
  amp.gain.setValueAtTime(0.001, t);
  amp.gain.exponentialRampToValueAtTime(volume, t + 0.025);
  amp.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(amp);
  amp.connect(context.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}
export function activateAudio() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Audio) return;
  context ??= new Audio();
  if (context.state === "suspended") context.resume().catch(() => {});
}
export function music(seconds, enabled) {
  if (!enabled) return;
  const beat = Math.floor(seconds / 0.9);
  if (beat === lastMusic) return;
  lastMusic = beat;
  note(melody[beat % melody.length], 0.65, 0.035);
  if (beat % 4 === 0) note(melody[beat % melody.length] / 2, 0.9, 0.025);
}
export function sound(enabled, kind) {
  if (!enabled) return;
  note(kind === "reward" ? 523.3 : 392, 0.16, 0.065);
  if (kind === "reward") note(659.3, 0.24, 0.06, 0.13);
}
