import { describe, expect, it } from 'vitest';
import {
  bufferLevelDb,
  clampThresholdDb,
  HOLD_MS,
  RELEASE_MS,
  REPORT_INTERVAL_MS,
  resolveVoiceGateConfig,
  SPEAKING_THRESHOLD_DB,
  VOICE_GATE_DEFAULT_THRESHOLD_DB,
  VOICE_LEVEL_FLOOR_DB,
  VoiceGate,
  type VoiceGateReport,
} from './voiceGate';

const RATE = 48000;
const QUANTUM = 128;
const msToQuanta = (ms: number) => Math.ceil((ms / 1000) * RATE / QUANTUM);

/** Sine whose RMS is `db` dBFS. */
function sineAt(db: number) {
  const amplitude = Math.SQRT2 * 10 ** (db / 20);
  let phase = 0;
  return (): Float32Array => {
    const block = new Float32Array(QUANTUM);
    for (let i = 0; i < QUANTUM; i++) {
      block[i] = amplitude * Math.sin(phase);
      phase += (2 * Math.PI * 440) / RATE;
    }
    return block;
  };
}

const silence = () => new Float32Array(QUANTUM);

/** Runs `quanta` render quanta of one-channel input; returns the last output and every report. */
function run(gate: VoiceGate, source: () => Float32Array, quanta: number, outChannels = 1) {
  let output: Float32Array[] = [];
  let input: Float32Array[] = [];
  const reports: VoiceGateReport[] = [];
  for (let q = 0; q < quanta; q++) {
    input = [source()];
    output = Array.from({ length: outChannels }, () => new Float32Array(QUANTUM));
    gate.process(input, output);
    const report = gate.takeReport();
    if (report) reports.push(report);
  }
  return { input, output, reports };
}

const peak = (buf: Float32Array) => buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('resolveVoiceGateConfig', () => {
  it('keeps the detector at the speaking threshold and passes everything when disabled', () => {
    expect(resolveVoiceGateConfig({ enabled: false, thresholdDb: -20, pushToTalk: false }))
      .toEqual({ thresholdDb: SPEAKING_THRESHOLD_DB, gating: false });
  });

  it('gates at the user threshold when enabled', () => {
    expect(resolveVoiceGateConfig({ enabled: true, thresholdDb: -35, pushToTalk: false }))
      .toEqual({ thresholdDb: -35, gating: true });
  });

  it('bypasses the gate under push-to-talk but keeps the user threshold for the indicator', () => {
    expect(resolveVoiceGateConfig({ enabled: true, thresholdDb: -35, pushToTalk: true }))
      .toEqual({ thresholdDb: -35, gating: false });
  });

  it('clamps and rounds out-of-range thresholds', () => {
    expect(clampThresholdDb(12)).toBe(0);
    expect(clampThresholdDb(-180)).toBe(VOICE_LEVEL_FLOOR_DB);
    expect(clampThresholdDb(-42.6)).toBe(-43);
    expect(clampThresholdDb(Number.NaN)).toBe(VOICE_GATE_DEFAULT_THRESHOLD_DB);
  });
});

describe('VoiceGate', () => {
  it('detects a voice quieter than the old 8-bit floor (-42 dBFS)', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -50, gating: false });
    run(gate, sineAt(-46), msToQuanta(20));
    expect(gate.active).toBe(true);
  });

  it('stays closed and silent below the threshold', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -40, gating: true });
    const { output } = run(gate, sineAt(-50), msToQuanta(200));
    expect(gate.active).toBe(false);
    expect(peak(output[0]!)).toBe(0);
  });

  it('opens within a few milliseconds and then passes the signal unchanged', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -50, gating: true });
    run(gate, sineAt(-30), 2);
    expect(gate.active).toBe(true);
    const { input, output } = run(gate, sineAt(-30), msToQuanta(10));
    expect(gate.currentGain).toBe(1);
    expect(Array.from(output[0]!)).toEqual(Array.from(input[0]!));
  });

  it('holds through a pause shorter than the hold time, then fades out', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -50, gating: true });
    run(gate, sineAt(-30), msToQuanta(100));

    // A word gap shorter than the hold keeps the gate fully open.
    run(gate, silence, msToQuanta(HOLD_MS / 2));
    expect(gate.active).toBe(true);
    expect(gate.currentGain).toBe(1);

    // Past the hold plus the envelope's decay, the gate closes...
    run(gate, silence, msToQuanta(HOLD_MS));
    expect(gate.active).toBe(false);
    expect(gate.currentGain).toBeLessThan(1);

    // ...and reaches silence within the release time.
    run(gate, silence, msToQuanta(RELEASE_MS));
    expect(gate.currentGain).toBe(0);
  });

  it('passes the signal untouched when gating is off, whatever the level', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -20, gating: false });
    const { input, output } = run(gate, sineAt(-60), msToQuanta(50));
    expect(gate.active).toBe(false);
    expect(Array.from(output[0]!)).toEqual(Array.from(input[0]!));
  });

  it('applies a new configuration on the next quantum', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -20, gating: true });
    run(gate, sineAt(-40), msToQuanta(50));
    expect(gate.active).toBe(false);
    gate.configure({ thresholdDb: -50, gating: true });
    run(gate, sineAt(-40), 1);
    expect(gate.active).toBe(true);
  });

  it('reports the level about every report interval', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -50, gating: false });
    const { reports } = run(gate, sineAt(-30), msToQuanta(REPORT_INTERVAL_MS * 10));
    expect(reports.length).toBeGreaterThanOrEqual(9);
    expect(reports.length).toBeLessThanOrEqual(11);
    const last = reports[reports.length - 1]!;
    expect(last.active).toBe(true);
    expect(last.levelDb).toBeGreaterThan(-31);
    expect(last.levelDb).toBeLessThan(-29);
  });

  it('copies a mono input to every output channel', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -50, gating: false });
    const { input, output } = run(gate, sineAt(-30), 1, 2);
    expect(Array.from(output[1]!)).toEqual(Array.from(input[0]!));
  });

  it('outputs silence and reports the floor with no input connected', () => {
    const gate = new VoiceGate(RATE, { thresholdDb: -50, gating: false });
    const reports: VoiceGateReport[] = [];
    for (let q = 0; q < msToQuanta(REPORT_INTERVAL_MS) + 1; q++) {
      const output = [new Float32Array(QUANTUM).fill(1)];
      gate.process([], output);
      expect(peak(output[0]!)).toBe(0);
      const report = gate.takeReport();
      if (report) reports.push(report);
    }
    expect(reports[0]).toEqual({ type: 'level', levelDb: VOICE_LEVEL_FLOOR_DB, active: false });
  });
});

describe('bufferLevelDb', () => {
  it('measures RMS in dBFS', () => {
    expect(bufferLevelDb(sineAt(-30)())).toBeCloseTo(-30, 0);
    expect(bufferLevelDb(new Float32Array(256))).toBe(VOICE_LEVEL_FLOOR_DB);
  });
});
