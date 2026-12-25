/**
 * Pure Web Audio synthesizer graph & voice scheduler for Poko Pinball Dungeon BGM.
 *
 * Signal flow:
 * - leadBus  (pan -0.06) ──┬──> melodicFilter (LPF) ──┐
 * - arpBus   (pan +0.26) ──┼──> delaySend ────────────┤
 * - bassBus  (pan  0.00) ──┘                          ├──> bgmMix -> bgmFade -> bgmDuck -> bgmGain
 * - delayLine (tempo-synced feedback LPF, pan -0.24) ─┤
 * - percBus  (pan  0.00) ──> percFilter (11.5kHz) ────┘  (bypasses melodic LPF so hi-hats stay crisp)
 */

import {
  BGM_STINGERS,
  type BgmIntensity,
  type BgmPercHit,
  type BgmStingerType,
  type BgmTrackSpec,
  type BgmVoiceTimbre,
  getBgmTrackSpec,
  getBusFilterCutoffHz,
  getEffectiveStepDurationSec,
  getScaleDegreeFreq,
  isBossIntensity,
  isMultiballIntensity,
  midiToFreq,
} from './bgmTracks';

export { getBgmTrackSpec, getEffectiveStepDurationSec };

export interface BgmAudioGraph {
  readonly melodicFilter: BiquadFilterNode;
  readonly percFilter: BiquadFilterNode;
  readonly leadBus: GainNode;
  readonly arpBus: GainNode;
  readonly bassBus: GainNode;
  readonly percBus: GainNode;
  readonly delaySend: GainNode;
  readonly delayNode: DelayNode;
  readonly delayFeedback: GainNode;
  readonly delayWet: GainNode;
  readonly bgmFade: GainNode;
  readonly bgmDuck: GainNode;
}

function createSafePanner(ctx: AudioContext, pan: number): AudioNode {
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    return panner;
  }
  const fallback = ctx.createGain();
  fallback.gain.value = 1;
  return fallback;
}

/**
 * Builds the 4-bus BGM mixing graph with tempo-synced spatial delay,
 * unmuffled percussion path, fade envelope, and ducking stage.
 */
export function createBgmAudioGraph(
  ctx: AudioContext,
  bgmGain: GainNode,
  initialTrack: BgmTrackSpec,
  initialIntensity: BgmIntensity,
): BgmAudioGraph {
  const bgmDuck = ctx.createGain();
  bgmDuck.gain.value = 1.0;
  bgmDuck.connect(bgmGain);

  const bgmFade = ctx.createGain();
  bgmFade.gain.value = 0.0001;
  bgmFade.connect(bgmDuck);

  const melodicFilter = ctx.createBiquadFilter();
  melodicFilter.type = 'lowpass';
  melodicFilter.frequency.value = getBusFilterCutoffHz(initialTrack, initialIntensity);
  melodicFilter.Q.value = 0.78;
  melodicFilter.connect(bgmFade);

  // Percussion bypasses the melodic lowpass so 6.4kHz+ hi-hats & snare snap stay crisp
  const percFilter = ctx.createBiquadFilter();
  percFilter.type = 'lowpass';
  percFilter.frequency.value = 11500;
  percFilter.Q.value = 0.6;
  percFilter.connect(bgmFade);

  // Subtle stereo separation across the 4 voices
  const leadBus = ctx.createGain();
  leadBus.gain.value = 1.0;
  const leadPan = createSafePanner(ctx, -0.06);
  leadBus.connect(leadPan);
  leadPan.connect(melodicFilter);

  const arpBus = ctx.createGain();
  arpBus.gain.value = 1.0;
  const arpPan = createSafePanner(ctx, 0.24);
  arpBus.connect(arpPan);
  arpPan.connect(melodicFilter);

  const bassBus = ctx.createGain();
  bassBus.gain.value = 1.0;
  bassBus.connect(melodicFilter);

  const percBus = ctx.createGain();
  percBus.gain.value = 1.0;
  percBus.connect(percFilter);

  // Shared tempo-synced stereo delay for dreamy dungeon space
  const delaySend = ctx.createGain();
  delaySend.gain.value = 1.0;

  const delayNode = ctx.createDelay(1.2);
  const initialStepDur = getEffectiveStepDurationSec(initialTrack, initialIntensity);
  delayNode.delayTime.value = Math.min(1.0, initialStepDur * initialTrack.delayStepRatio);

  const delayTone = ctx.createBiquadFilter();
  delayTone.type = 'lowpass';
  delayTone.frequency.value = 2600;
  delayTone.Q.value = 0.65;

  const delayFeedback = ctx.createGain();
  delayFeedback.gain.value = initialTrack.delayFeedback;

  const delayWet = ctx.createGain();
  delayWet.gain.value = initialTrack.delayWet;

  const delayPan = createSafePanner(ctx, -0.24);

  delaySend.connect(delayNode);
  delayNode.connect(delayTone);
  delayTone.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayTone.connect(delayPan);
  delayPan.connect(delayWet);
  delayWet.connect(bgmFade);

  return {
    melodicFilter,
    percFilter,
    leadBus,
    arpBus,
    bassBus,
    percBus,
    delaySend,
    delayNode,
    delayFeedback,
    delayWet,
    bgmFade,
    bgmDuck,
  };
}

/** Smoothly aligns melodic bus filter and tempo-synced delay with the active track & intensity. */
export function syncBgmGraphParams(
  ctx: AudioContext,
  graph: BgmAudioGraph,
  track: BgmTrackSpec,
  intensity: BgmIntensity,
): void {
  const now = ctx.currentTime;
  const cutoff = getBusFilterCutoffHz(track, intensity);
  const q =
    intensity === 'boss_multiball'
      ? 1.2
      : intensity === 'multiball'
        ? 1.12
        : intensity === 'boss'
          ? 1.02
          : 0.78;
  graph.melodicFilter.frequency.setTargetAtTime(cutoff, now, 0.12);
  graph.melodicFilter.Q.setTargetAtTime(q, now, 0.12);

  const stepDur = getEffectiveStepDurationSec(track, intensity);
  const delaySec = Math.max(0.08, Math.min(1.0, stepDur * track.delayStepRatio));
  graph.delayNode.delayTime.setTargetAtTime(delaySec, now, 0.18);
  graph.delayFeedback.gain.setTargetAtTime(track.delayFeedback, now, 0.15);
  graph.delayWet.gain.setTargetAtTime(
    isMultiballIntensity(intensity) ? Math.min(0.24, track.delayWet * 1.18) : track.delayWet,
    now,
    0.15,
  );
}

/** Smoothly fades the BGM stage in or out to prevent clicks and overlapping tails on cuts. */
export function rampBgmFade(
  ctx: AudioContext,
  graph: BgmAudioGraph,
  targetGain: number,
  durationSec: number,
  fromGain?: number,
  delaySec = 0,
): void {
  const now = ctx.currentTime;
  const startAt = now + Math.max(0, delaySec);
  const gainParam = graph.bgmFade.gain;
  const clampedTarget = Math.max(0.0001, targetGain);
  const safeDur = Math.max(0.015, durationSec);

  if (fromGain !== undefined) {
    gainParam.cancelScheduledValues(now);
    const startVal = Math.max(0.0001, fromGain);
    gainParam.setValueAtTime(startVal, startAt);
    gainParam.linearRampToValueAtTime(clampedTarget, startAt + safeDur);
    return;
  }

  const paramWithHold = gainParam as AudioParam & {
    cancelAndHoldAtTime?: (cancelTime: number) => AudioParam;
  };
  if (typeof paramWithHold.cancelAndHoldAtTime === 'function') {
    try {
      paramWithHold.cancelAndHoldAtTime(now);
    } catch {
      gainParam.cancelScheduledValues(now);
      gainParam.setValueAtTime(Math.max(0.0001, gainParam.value), now);
    }
  } else {
    gainParam.cancelScheduledValues(now);
    gainParam.setValueAtTime(Math.max(0.0001, gainParam.value), now);
  }

  if (delaySec > 0) {
    gainParam.setValueAtTime(Math.max(0.0001, gainParam.value), startAt);
  }
  gainParam.linearRampToValueAtTime(clampedTarget, startAt + safeDur);
}

/** Disconnects all nodes of a retired BGM graph after its fade-out finishes. */
export function disposeBgmAudioGraph(graph: BgmAudioGraph): void {
  const nodes: AudioNode[] = [
    graph.leadBus,
    graph.arpBus,
    graph.bassBus,
    graph.percBus,
    graph.melodicFilter,
    graph.percFilter,
    graph.delaySend,
    graph.delayNode,
    graph.delayFeedback,
    graph.delayWet,
    graph.bgmFade,
    graph.bgmDuck,
  ];
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // Ignore disconnect errors on already-detached or mocked AudioNodes.
    }
  }
}

/** Temporarily ducks BGM under impactful SFX or musical stingers, then recovers smoothly. */
export function triggerBgmDuck(
  ctx: AudioContext,
  graph: BgmAudioGraph,
  duckLevel = 0.56,
  holdSec = 0.18,
  releaseSec = 0.28,
): void {
  const now = ctx.currentTime;
  const gainParam = graph.bgmDuck.gain;
  gainParam.cancelScheduledValues(now);
  const current = Math.max(0.05, Math.min(1.0, gainParam.value));
  const clampedTarget = Math.max(0.12, Math.min(current, duckLevel));
  gainParam.setValueAtTime(current, now);
  gainParam.linearRampToValueAtTime(clampedTarget, now + 0.025);
  gainParam.setValueAtTime(clampedTarget, now + 0.025 + holdSec);
  gainParam.linearRampToValueAtTime(1.0, now + 0.025 + holdSec + releaseSec);
}

function scheduleMelodicVoice(
  ctx: AudioContext,
  dest: AudioNode,
  delaySend: AudioNode | null,
  noiseBuffer: AudioBuffer | null,
  freq: number,
  time: number,
  durationSec: number,
  timbre: BgmVoiceTimbre,
  gainScale = 1,
): void {
  const peakGain = timbre.gain * gainScale;
  if (peakGain <= 0.0005 || !Number.isFinite(freq) || freq <= 0) return;

  const attack = Math.min(timbre.attackSec, durationSec * 0.35);
  const totalDur = Math.max(durationSec, attack + 0.05);
  const release = Math.min(timbre.releaseSec, totalDur * 0.55);
  const sustainEnd = Math.max(time + attack + 0.015, time + totalDur - release);

  const osc = ctx.createOscillator();
  osc.type = timbre.wave;
  osc.frequency.setValueAtTime(freq, time);
  if (timbre.detuneCents) {
    osc.detune.setValueAtTime(timbre.detuneCents, time);
  }

  // ADSR gain envelope for expressive held notes and crisp plucks
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peakGain, time + attack);

  if (
    timbre.decaySec !== undefined &&
    timbre.sustainLevel !== undefined &&
    sustainEnd > time + attack + 0.02
  ) {
    const decayEnd = Math.min(sustainEnd, time + attack + timbre.decaySec);
    const sustainGain = Math.max(0.0002, peakGain * timbre.sustainLevel);
    env.gain.exponentialRampToValueAtTime(sustainGain, decayEnd);
    if (sustainEnd > decayEnd + 0.005) {
      env.gain.setValueAtTime(sustainGain, sustainEnd);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, time + totalDur);
  } else {
    env.gain.exponentialRampToValueAtTime(0.0001, time + totalDur);
  }

  // Per-voice dynamic filter envelope when specified (or for rich sawtooth / dark bass)
  const needsFilter =
    timbre.filterEnvHz !== undefined || timbre.wave === 'sawtooth' || timbre.filterCutoffHz < 2000;
  if (needsFilter) {
    const voiceFilter = ctx.createBiquadFilter();
    voiceFilter.type = 'lowpass';
    const baseCutoff = Math.max(120, Math.min(14000, timbre.filterCutoffHz));
    if (timbre.filterEnvHz && timbre.filterEnvHz > baseCutoff) {
      const peakCutoff = Math.min(14000, timbre.filterEnvHz);
      const envDecay = Math.max(0.03, timbre.filterEnvDecaySec ?? 0.09);
      voiceFilter.frequency.setValueAtTime(peakCutoff, time);
      voiceFilter.frequency.exponentialRampToValueAtTime(baseCutoff, time + envDecay);
    } else {
      voiceFilter.frequency.setValueAtTime(baseCutoff, time);
    }
    voiceFilter.Q.setValueAtTime(timbre.filterQ ?? 0.9, time);
    osc.connect(voiceFilter);
    voiceFilter.connect(env);
  } else {
    osc.connect(env);
  }

  env.connect(dest);

  // Optional stereo delay send for spatial depth
  if (delaySend && timbre.delaySend && timbre.delaySend > 0.01) {
    const sendGain = ctx.createGain();
    sendGain.gain.value = timbre.delaySend;
    env.connect(sendGain);
    sendGain.connect(delaySend);
  }

  osc.start(time);
  osc.stop(time + totalDur + 0.025);

  // Harmonic overtone / sub-oscillator richness
  if (timbre.overtoneRatio && timbre.overtoneGain) {
    const overtoneFreq = freq * timbre.overtoneRatio;
    if (overtoneFreq > 28 && overtoneFreq < 12000) {
      const overOsc = ctx.createOscillator();
      const overEnv = ctx.createGain();
      overOsc.type = 'sine';
      overOsc.frequency.setValueAtTime(overtoneFreq, time);

      const overDur = Math.max(0.05, totalDur * 0.72);
      overEnv.gain.setValueAtTime(0.0001, time);
      overEnv.gain.linearRampToValueAtTime(peakGain * timbre.overtoneGain, time + attack);
      overEnv.gain.exponentialRampToValueAtTime(0.0001, time + overDur);

      overOsc.connect(overEnv);
      overEnv.connect(dest);
      overOsc.start(time);
      overOsc.stop(time + overDur + 0.02);
    }
  }

  // Subtle mallet/pluck transient click for wooden marimba & celesta realism
  if (timbre.pluckClick && timbre.pluckClick > 0 && noiseBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(5200, Math.max(1200, freq * 3.5)), time);
    bp.Q.setValueAtTime(2.6, time);
    const clickEnv = ctx.createGain();
    clickEnv.gain.setValueAtTime(0.0001, time);
    clickEnv.gain.linearRampToValueAtTime(peakGain * timbre.pluckClick, time + 0.002);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.014);

    src.connect(bp);
    bp.connect(clickEnv);
    clickEnv.connect(dest);
    src.start(time);
    src.stop(time + 0.018);
  }
}

function scheduleKick(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(142, time);
  osc.frequency.exponentialRampToValueAtTime(44, time + 0.088);

  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(level, time + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.125);

  osc.connect(env);
  env.connect(dest);
  osc.start(time);
  osc.stop(time + 0.14);
}

function scheduleHat(
  ctx: AudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer | null,
  time: number,
  level: number,
  open = false,
): void {
  if (!noiseBuffer) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(open ? 5600 : 6800, time);

  const dur = open ? 0.11 : 0.036;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(level, time + 0.0025);
  env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  src.connect(hp);
  hp.connect(env);
  env.connect(dest);
  src.start(time);
  src.stop(time + dur + 0.012);
}

function scheduleRim(ctx: AudioContext, dest: AudioNode, time: number, level: number): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(900, time);
  osc.frequency.exponentialRampToValueAtTime(520, time + 0.026);

  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(level, time + 0.0025);
  env.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);

  osc.connect(env);
  env.connect(dest);
  osc.start(time);
  osc.stop(time + 0.05);
}

function scheduleSnare(
  ctx: AudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer | null,
  time: number,
  level: number,
): void {
  // Snare body tone
  const body = ctx.createOscillator();
  const bodyEnv = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(240, time);
  body.frequency.exponentialRampToValueAtTime(130, time + 0.045);
  bodyEnv.gain.setValueAtTime(0.0001, time);
  bodyEnv.gain.linearRampToValueAtTime(level * 0.65, time + 0.003);
  bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);
  body.connect(bodyEnv);
  bodyEnv.connect(dest);
  body.start(time);
  body.stop(time + 0.075);

  // Snare wire noise snap
  if (!noiseBuffer) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2400, time);
  bp.Q.setValueAtTime(1.1, time);

  const nEnv = ctx.createGain();
  nEnv.gain.setValueAtTime(0.0001, time);
  nEnv.gain.linearRampToValueAtTime(level * 0.72, time + 0.003);
  nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

  src.connect(bp);
  bp.connect(nEnv);
  nEnv.connect(dest);
  src.start(time);
  src.stop(time + 0.1);
}

function schedulePercussionStep(
  ctx: AudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer | null,
  hit: BgmPercHit,
  stepIdx: number,
  time: number,
  baseGain: number,
  intensity: BgmIntensity,
  isVariationTurnaround: boolean,
  isCamp: boolean,
): void {
  const boss = isBossIntensity(intensity);
  const elevated = intensity !== 'normal';

  let effectiveHit: BgmPercHit = hit;
  if (!isCamp && !effectiveHit && elevated && stepIdx % 2 === 1) {
    effectiveHit = 'hat';
  }
  // Subtle turnaround fill on odd-cycle phrase endings for non-camp tracks
  if (!isCamp && isVariationTurnaround) {
    if (stepIdx % 32 === 30) effectiveHit = 'snare';
    else if (stepIdx % 32 === 31) effectiveHit = 'openhat';
  }
  if (!effectiveHit) return;

  if (effectiveHit === 'kick' || effectiveHit === 'kick+hat') {
    const kickLevel = baseGain * (boss ? 1.55 : elevated ? 1.35 : 0.96);
    scheduleKick(ctx, dest, time, kickLevel);
  }
  if (effectiveHit === 'snare') {
    const snareLevel = baseGain * (boss ? 0.92 : elevated ? 0.8 : 0.56);
    scheduleSnare(ctx, dest, noiseBuffer, time, snareLevel);
  }
  if (effectiveHit === 'rim') {
    if (isCamp || elevated || stepIdx % 4 === 2) {
      const rimLevel = baseGain * (isCamp ? 0.55 : elevated ? 0.76 : 0.48);
      scheduleRim(ctx, dest, time, rimLevel);
    }
  }
  if (effectiveHit === 'hat' || effectiveHit === 'kick+hat') {
    const hatLevel = baseGain * (isCamp ? 0.28 : elevated ? 0.42 : 0.26);
    scheduleHat(ctx, dest, noiseBuffer, time, hatLevel, false);
  }
  if (effectiveHit === 'openhat') {
    const openLevel = baseGain * (elevated ? 0.44 : 0.28);
    scheduleHat(ctx, dest, noiseBuffer, time, openLevel, true);
  }
}

/**
 * Schedules one eighth-note step across all 4 buses + adaptive boss/multiball/variation layers.
 */
export function scheduleBgmStepOnGraph(
  ctx: AudioContext,
  graph: BgmAudioGraph,
  noiseBuffer: AudioBuffer | null,
  track: BgmTrackSpec,
  stepIndex: number,
  cycleCount: number,
  time: number,
  stepDur: number,
  intensity: BgmIntensity,
): void {
  const totalSteps = track.leadNotes.length;
  const idx = stepIndex % totalSteps;
  const isCamp = track.id === 'camp';
  const boss = !isCamp && isBossIntensity(intensity);
  const multiball = !isCamp && isMultiballIntensity(intensity);
  const oddCycle = cycleCount % 2 === 1;
  const isVariationSection = !isCamp && oddCycle && ((idx >= 32 && idx < 64) || idx >= 96);
  const isVariationTurnaround = !isCamp && oddCycle && (idx % 32 === 30 || idx % 32 === 31);

  const leadFreq = track.leadNotes[idx];
  const leadHold = Math.max(1, track.leadHolds[idx] ?? 1);
  const arpFreq = track.arpNotes[idx % track.arpNotes.length];
  const arpHold = Math.max(1, track.arpHolds[idx % track.arpHolds.length] ?? 1);
  const bassFreq = track.bassNotes[idx % track.bassNotes.length];
  const bassHold = Math.max(1, track.bassHolds[idx % track.bassHolds.length] ?? 1);
  const percHit = track.percSteps[idx % track.percSteps.length] ?? null;

  // 1. Lead melody (+ odd-cycle phrase color & Multiball octave shimmer)
  if (leadFreq !== null && leadFreq !== undefined) {
    const leadDur = Math.max(track.leadTimbre.releaseSec, stepDur * leadHold * 0.96);
    scheduleMelodicVoice(
      ctx,
      graph.leadBus,
      graph.delaySend,
      noiseBuffer,
      leadFreq,
      time,
      leadDur,
      track.leadTimbre,
      1.0,
    );

    if (multiball && idx % 2 === 0 && leadFreq * 2 < 4200) {
      scheduleMelodicVoice(
        ctx,
        graph.leadBus,
        graph.delaySend,
        null,
        leadFreq * 2,
        time,
        leadDur * 0.68,
        {
          wave: 'sine',
          filterCutoffHz: 4800,
          attackSec: 0.008,
          releaseSec: 0.14,
          gain: track.leadTimbre.gain * 0.34,
          delaySend: 0.4,
        },
        1.0,
      );
    } else if (isVariationSection && idx % 16 === 0 && leadFreq * 1.5 < 3800) {
      // Subtle fifth harmonic color on odd-cycle phrase downbeats
      scheduleMelodicVoice(
        ctx,
        graph.leadBus,
        graph.delaySend,
        null,
        leadFreq * 1.5,
        time,
        leadDur * 0.65,
        {
          wave: 'sine',
          filterCutoffHz: 3400,
          attackSec: 0.015,
          releaseSec: 0.18,
          gain: track.leadTimbre.gain * 0.22,
          delaySend: 0.45,
        },
        1.0,
      );
    }
  }

  // 2. Chord arpeggio bed (gentle in camp/normal, dense in boss, sparkling high echo in multiball)
  if (arpFreq !== null && arpFreq !== undefined) {
    const playArp = isCamp || intensity !== 'normal' || idx % 2 === 0 || idx % 4 === 3;
    if (playArp) {
      const arpScale = multiball ? 1.02 : boss ? 0.94 : isCamp ? 0.85 : 0.72;
      const arpDur = Math.max(track.arpTimbre.releaseSec, stepDur * arpHold * 0.92);
      scheduleMelodicVoice(
        ctx,
        graph.arpBus,
        graph.delaySend,
        null,
        arpFreq,
        time,
        arpDur,
        track.arpTimbre,
        arpScale,
      );

      if (multiball && arpFreq * 2 < 4600) {
        scheduleMelodicVoice(
          ctx,
          graph.arpBus,
          graph.delaySend,
          null,
          arpFreq * 2,
          time + stepDur * 0.5,
          stepDur * 0.55,
          {
            wave: 'sine',
            filterCutoffHz: 5200,
            attackSec: 0.005,
            releaseSec: 0.1,
            gain: track.arpTimbre.gain * 0.42,
            delaySend: 0.45,
          },
          1.0,
        );
      }
    }
  }

  // 3. Bassline foundation (+ Boss driving offbeat pulse & bar-downbeat low power pad)
  if (bassFreq !== null && bassFreq !== undefined) {
    const bassDur = Math.max(track.bassTimbre.releaseSec, stepDur * bassHold * 0.98);
    const bassScale = intensity === 'normal' ? 0.94 : 1.14;
    scheduleMelodicVoice(
      ctx,
      graph.bassBus,
      null,
      null,
      bassFreq,
      time,
      bassDur,
      track.bassTimbre,
      bassScale,
    );

    // Boss tension pedal pad on bar downbeats (warm low fifth for dramatic gravity)
    if (boss && idx % 8 === 0) {
      const padDur = stepDur * 6.5;
      const padTimbre: BgmVoiceTimbre = {
        wave: 'sawtooth',
        filterCutoffHz: 560,
        filterQ: 0.9,
        filterEnvHz: 1150,
        filterEnvDecaySec: 0.22,
        attackSec: 0.06,
        decaySec: 0.25,
        sustainLevel: 0.72,
        releaseSec: 0.35,
        gain: 0.052,
      };
      scheduleMelodicVoice(
        ctx,
        graph.bassBus,
        null,
        null,
        bassFreq * 2,
        time,
        padDur,
        padTimbre,
        1,
      );
      scheduleMelodicVoice(
        ctx,
        graph.bassBus,
        null,
        null,
        bassFreq * 3,
        time,
        padDur,
        padTimbre,
        0.65,
      );
    }
  } else if (!isCamp && intensity !== 'normal' && idx % 2 === 1) {
    const prevIdx = (idx - 1 + track.bassNotes.length) % track.bassNotes.length;
    const prevBass = track.bassNotes[prevIdx];
    if (prevBass !== null && prevBass !== undefined) {
      scheduleMelodicVoice(
        ctx,
        graph.bassBus,
        null,
        null,
        prevBass,
        time,
        stepDur * 0.78,
        track.bassTimbre,
        0.46,
      );
    }
  }

  // 4. Percussion kit on dedicated unmuffled percussion bus
  schedulePercussionStep(
    ctx,
    graph.percBus,
    noiseBuffer,
    percHit,
    idx,
    time,
    track.percGain,
    intensity,
    isVariationTurnaround,
    isCamp,
  );
}

/**
 * Schedules a key-adapted musical stinger (Boss intro, Victory fanfare, or Defeat cadence).
 * Returns the approximate total stinger duration in seconds for ducking alignment.
 */
export function scheduleStingerOnGraph(
  ctx: AudioContext,
  dest: AudioNode,
  delaySend: AudioNode | null,
  track: BgmTrackSpec,
  type: BgmStingerType,
): number {
  const notes = BGM_STINGERS[type];
  const now = ctx.currentTime + 0.015;
  let maxEnd = 0.8;

  for (const note of notes) {
    const freq =
      note.semitoneOverride !== undefined
        ? midiToFreq(track.scaleRootMidi + (note.octaveShift ?? 0) * 12 + note.semitoneOverride)
        : getScaleDegreeFreq(track, note.degree, note.octaveShift ?? 0);

    const start = now + note.offsetSec;
    maxEnd = Math.max(maxEnd, note.offsetSec + note.durationSec);

    scheduleMelodicVoice(
      ctx,
      dest,
      delaySend,
      null,
      freq,
      start,
      note.durationSec,
      {
        wave: note.wave,
        filterCutoffHz: note.wave === 'sawtooth' ? 1400 : 3200,
        filterEnvHz: note.wave === 'sawtooth' ? 3200 : 4800,
        filterEnvDecaySec: 0.12,
        attackSec: 0.012,
        decaySec: 0.12,
        sustainLevel: 0.65,
        releaseSec: Math.min(0.28, note.durationSec * 0.45),
        gain: note.gain,
        overtoneRatio: type === 'victory' ? 2.0 : undefined,
        overtoneGain: type === 'victory' ? 0.16 : undefined,
        delaySend: 0.38,
      },
      1.0,
    );
  }

  return maxEnd;
}
