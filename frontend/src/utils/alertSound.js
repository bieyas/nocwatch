let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function triggerHarmonicTone(ctx, dest, { freq, start, dur, volume = 0.16, type = 'sine' }) {
  const t0 = ctx.currentTime + start;

  // Fundamental + soft octave overtone for a warm glass/chime timbre
  const oscMain = ctx.createOscillator();
  const oscHarm = ctx.createOscillator();
  const gainMain = ctx.createGain();
  const gainHarm = ctx.createGain();

  oscMain.type = type;
  oscMain.frequency.setValueAtTime(freq, t0);

  oscHarm.type = 'sine';
  oscHarm.frequency.setValueAtTime(freq * 2, t0);

  gainMain.gain.setValueAtTime(0.0001, t0);
  gainMain.gain.exponentialRampToValueAtTime(volume, t0 + 0.018);
  gainMain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  gainHarm.gain.setValueAtTime(0.0001, t0);
  gainHarm.gain.exponentialRampToValueAtTime(volume * 0.25, t0 + 0.015);
  gainHarm.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.75);

  oscMain.connect(gainMain);
  oscHarm.connect(gainHarm);
  gainMain.connect(dest);
  gainHarm.connect(dest);

  oscMain.start(t0);
  oscHarm.start(t0);
  oscMain.stop(t0 + dur + 0.03);
  oscHarm.stop(t0 + dur + 0.03);
}

/**
 * Play a warm, studio-grade synthesized NOC alert tone using Web Audio API.
 * - 'critical': Crisp NOC Radar Dual-Pulse (A5 -> E6 -> A5 -> E6) with gentle echo
 * - 'warning': Pleasant Glass Chime (C5 -> G5)
 * @param {'critical' | 'warning'} severity
 */
export function playAlertTone(severity = 'warning') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    // Master low-pass filter + subtle feedback delay for smooth non-harsh NOC sound
    const master = ctx.createBiquadFilter();
    master.type = 'lowpass';
    master.frequency.setValueAtTime(3200, ctx.currentTime);

    const delay = ctx.createDelay(0.5);
    delay.delayTime.setValueAtTime(0.14, ctx.currentTime);
    const delayGain = ctx.createGain();
    delayGain.gain.setValueAtTime(0.22, ctx.currentTime);

    master.connect(ctx.destination);
    master.connect(delay);
    delay.connect(delayGain);
    delayGain.connect(ctx.destination);

    if (severity === 'critical') {
      // Crisp NOC Radar Pulse (distinct & urgent without harsh square-wave buzzing)
      triggerHarmonicTone(ctx, master, { freq: 783.99, start: 0.0, dur: 0.18, volume: 0.18, type: 'triangle' });
      triggerHarmonicTone(ctx, master, { freq: 1046.5, start: 0.16, dur: 0.22, volume: 0.2, type: 'sine' });
      triggerHarmonicTone(ctx, master, { freq: 783.99, start: 0.44, dur: 0.18, volume: 0.18, type: 'triangle' });
      triggerHarmonicTone(ctx, master, { freq: 1046.5, start: 0.6, dur: 0.34, volume: 0.2, type: 'sine' });
    } else {
      // Warm Glass Chime for link warnings
      triggerHarmonicTone(ctx, master, { freq: 587.33, start: 0.0, dur: 0.22, volume: 0.15, type: 'sine' });
      triggerHarmonicTone(ctx, master, { freq: 880.0, start: 0.14, dur: 0.36, volume: 0.17, type: 'sine' });
    }

    return true;
  } catch {
    return false;
  }
}
