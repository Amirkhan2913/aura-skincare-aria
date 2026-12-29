/**
 * Computes normalized 0..1 audio amplitude from an AnalyserNode time-domain buffer
 * without allocating memory inside animation frames.
 */
export function computeTimeDomainLevel(
  samples: ArrayLike<number>,
  gain = 4.0
): number {
  const len = samples.length;
  if (len === 0) return 0;

  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const centered = (samples[i] - 128) / 128;
    sumSq += centered * centered;
  }

  const rms = Math.sqrt(sumSq / len);
  if (!Number.isFinite(rms)) return 0;
  return Math.min(1, Math.max(0, rms * gain));
}

const BAR_WEIGHTS = [0.62, 0.88, 1.0, 0.9, 0.66] as const;
const BAR_FREQ_BINS = [2, 5, 9, 14, 21] as const;

/**
 * Computes 5 responsive bar scales (0.18..1.0) for Aria's speaking indicator
 * by blending voice-band FFT energy with overall waveform amplitude.
 */
export function computeFiveBarLevels(
  freqBins: ArrayLike<number>,
  timeLevel: number
): [number, number, number, number, number] {
  const clampedTime = Math.min(1, Math.max(0, timeLevel));
  const out: [number, number, number, number, number] = [0.2, 0.2, 0.2, 0.2, 0.2];

  for (let i = 0; i < 5; i++) {
    const binIdx = BAR_FREQ_BINS[i];
    const binRaw = binIdx < freqBins.length ? freqBins[binIdx] / 255 : 0;
    const blended = clampedTime * 0.55 + binRaw * 0.45;
    const weighted = blended * BAR_WEIGHTS[i];
    out[i] = Math.min(1, 0.18 + weighted * 0.82);
  }

  return out;
}
