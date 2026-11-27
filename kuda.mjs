#!/usr/bin/env node
/**
 * kuda.mjs — 0-Byte Pure-Physics Branched Vocal Tract Digital Waveguide Speech Synthesis Engine (KUDA)
 *
 * A 100% pure JavaScript, zero-dependency, 0-byte weights, zero-EQ physical vocal-tract synthesizer
 * with no separate formant filter bank. Supports both Japanese and New Zealand English (en-nz)
 * using a true branched vocal-tract digital waveguide (Kelly-Lochbaum).
 *
 * Modular Architecture (Acyclic Pure Functional ESM DAG):
 *   - vocal_tract_geometry.mjs : Anatomical constants, consonant tables, PRNG, smoothers, vowel/consonant areas
 *   - japanese_phonology.mjs   : Romaji/Kana normalizer, phonological rewrites, Tokyo pitch-accent F0, mora events
 *   - nze_phonology.mjs        : New Zealand English G2P dictionaries, phoneme tokenizer, syllable events, F0 contour
 *   - articulatory_score.mjs   : Unified 5ms articulatory, aerodynamic, glottal, and F0 trajectory planner (`buildScore`)
 *   - kuda.mjs                 : 4-branch Kelly-Lochbaum waveguide DSP (`synthKuda`), WAV encoder, public re-exports, CLI
 *
 * Runtime:
 *   - ESM: `import { synthKuda } from "./kuda.mjs"; const { wav, samples, sr } = synthKuda("konnichiwa");`
 *   - CLI: `node kuda.mjs [--lang ja|en-nz] [--preset kawaii|amae|genki] [--sr 24000|44100] [--flat Hz] -o out.wav "text"`
 */
import {
  SR,
  oral_tract_section_count,
  nasal_tract_section_count,
  sinus_branch_section_count,
  piriform_fossa_section_count,
  velum_junction_section_index,
  sinus_junction_section_index,
  piriform_junction_section_index,
  makeRng,
} from "./vocal_tract_geometry.mjs";
import { buildScore } from "./articulatory_score.mjs";

export { SR, makeRng, smooth1, buildVowelArea } from "./vocal_tract_geometry.mjs";
export { romajiToKata, toKata, ACCENT_KAWAII, annotate, f0Rule } from "./japanese_phonology.mjs";
export {
  NZE_DIPHTHONG_DICTIONARY,
  NZE_WORD_EXCEPTION_DICTIONARY,
  NZE_POLYGRAPH_DICTIONARY,
  NZE_TRIGRAPH_DICTIONARY,
  NZE_DIGRAPH_DICTIONARY,
  NZE_VOWEL_DICTIONARY,
  NZE_LONG_VOWEL_DICTIONARY,
  NZE_CONSONANT_DICTIONARY,
  englishToNzePhonemes,
} from "./nze_phonology.mjs";
export { buildScore } from "./articulatory_score.mjs";

// WHAT: Voice-quality presets controlling baseline F0, smile lip-spreading, Fant-LF Rd shape, breathiness, and speech rate.
// WHY: Allows switching between expressive young-female vocal archetypes without changing the physical tract geometry.
export const KUDA_PRESETS = Object.freeze({
  kawaii: Object.freeze({ hz: 296.0, smile: 0.54, rd_base: 1.40, rd_tail: 2.14, scoop: 1.54, asp: 0.044, aspMid: 0.178, rate: 1.00 }),
  amae:   Object.freeze({ hz: 286.0, smile: 0.48, rd_base: 1.54, rd_tail: 2.28, scoop: 1.68, asp: 0.050, aspMid: 0.195, rate: 1.08 }),
  genki:  Object.freeze({ hz: 306.0, smile: 0.60, rd_base: 1.38, rd_tail: 2.06, scoop: 1.35, asp: 0.044, aspMid: 0.182, rate: 0.95 }),
});

// WHAT: Encode normalized mono floating-point audio samples [-1, 1] into a 16-bit PCM RIFF/WAVE Uint8Array.
// WHY: Provides zero-dependency binary WAV export for both Node.js CLI file output and browser Blob downloads.
export function encodeWav(pcm_samples, sample_rate = SR) {
  const sample_count = pcm_samples.length;
  const wav_buffer = new ArrayBuffer(44 + sample_count * 2);
  const wav_data_view = new DataView(wav_buffer);
  const writeAsciiHeaderTag = (byte_offset, ascii_string) => {
    for (let char_offset = 0; char_offset < ascii_string.length; char_offset++) {
      wav_data_view.setUint8(byte_offset + char_offset, ascii_string.charCodeAt(char_offset));
    }
  };
  writeAsciiHeaderTag(0, "RIFF");
  wav_data_view.setUint32(4, 36 + sample_count * 2, true);
  writeAsciiHeaderTag(8, "WAVEfmt ");
  wav_data_view.setUint32(16, 16, true);
  wav_data_view.setUint16(20, 1, true);
  wav_data_view.setUint16(22, 1, true);
  wav_data_view.setUint32(24, sample_rate, true);
  wav_data_view.setUint32(28, sample_rate * 2, true);
  wav_data_view.setUint16(32, 2, true);
  wav_data_view.setUint16(34, 16, true);
  writeAsciiHeaderTag(36, "data");
  wav_data_view.setUint32(40, sample_count * 2, true);
  for (let sample_index = 0; sample_index < sample_count; sample_index++) {
    const clamped_sample = Math.max(-1.0, Math.min(1.0, pcm_samples[sample_index]));
    wav_data_view.setInt16(44 + sample_index * 2, Math.round(clamped_sample * 32767.0), true);
  }
  return new Uint8Array(wav_buffer);
}

// WHAT: Apply a 4th-order Linkwitz-Riley anti-aliasing low-pass filter (2 cascaded Q=1/sqrt(2) biquads).
// WHY: Suppresses aliasing when downsampling from 44.1 kHz to 24 kHz while avoiding impulse overshoot/ringing on plosive transients.
function applyAntiAliasLpf(input_samples_buffer, input_sample_rate_hz, cutoff_frequency_hz) {
  const angular_cutoff = 2.0 * Math.PI * cutoff_frequency_hz / input_sample_rate_hz;
  const cos_omega = Math.cos(angular_cutoff);
  const sin_omega = Math.sin(angular_cutoff);
  const resonance_alpha = sin_omega / Math.SQRT2;
  const numerator_b0 = (1 - cos_omega) * 0.5;
  const numerator_b1 = 1 - cos_omega;
  const numerator_b2 = numerator_b0;
  const denom_a0 = 1 + resonance_alpha;
  const denom_a1 = -2 * cos_omega;
  const denom_a2 = 1 - resonance_alpha;
  const norm_b0 = numerator_b0 / denom_a0;
  const norm_b1 = numerator_b1 / denom_a0;
  const norm_b2 = numerator_b2 / denom_a0;
  const norm_a1 = denom_a1 / denom_a0;
  const norm_a2 = denom_a2 / denom_a0;

  let current_stage_buffer = input_samples_buffer;
  for (let stage_index = 0; stage_index < 2; stage_index++) {
    const filtered_output = new Float32Array(current_stage_buffer.length);
    let delay_x1 = 0;
    let delay_x2 = 0;
    let delay_y1 = 0;
    let delay_y2 = 0;
    for (let sample_index = 0; sample_index < current_stage_buffer.length; sample_index++) {
      const current_x0 = current_stage_buffer[sample_index];
      const current_y0 = norm_b0 * current_x0 + norm_b1 * delay_x1 + norm_b2 * delay_x2 - norm_a1 * delay_y1 - norm_a2 * delay_y2;
      delay_x2 = delay_x1;
      delay_x1 = current_x0;
      delay_y2 = delay_y1;
      delay_y1 = current_y0;
      filtered_output[sample_index] = current_y0;
    }
    current_stage_buffer = filtered_output;
  }
  return current_stage_buffer;
}

// WHAT: Synthesize speech waveform from Japanese or New Zealand English text using the 4-branch Kelly-Lochbaum vocal tract waveguide and Fant-LF glottal source.
// WHY: Runs the 88.2 kHz oversampled scattering lattice, 4-channel turbulence dipoles, radiation impedance, and post-processing into PCM/WAV.
export function synthKuda(input_text, synthesis_options = {}) {
  const preset_configuration = KUDA_PRESETS[synthesis_options.preset || "kawaii"] || KUDA_PRESETS.kawaii;
  const merged_options = { ...preset_configuration, ...synthesis_options };
  const {
    seed = 2024,
    asp = 0.044,
    aspMid = 0.175,
    bernS = 3.58,
    srOut = 24000,
  } = merged_options;

  const score_trajectories = buildScore(input_text, merged_options);
  const {
    n: frame_count,
    fpz: frame_period_sec,
    A_tr,
    velSm,
    voSm,
    rdSm,
    chinkSm,
    pLungSm,
    fricSm,
    sibAlvFricSm,
    sibPalFricSm,
    broadFricSm,
    glotFricSm,
    burstSm,
    labPopSm,
    fricJ_tr,
    stopSm,
    sighSm,
    f0_fr,
    voicedBool,
  } = score_trajectories;

  const base_sample_count = Math.max(1, Math.trunc(frame_count * frame_period_sec * SR));
  const synthesis_rng = makeRng(seed);

  // WHAT: Pre-allocate localized traveling-wave delay-line buffers for oral, nasal, sinus, and piriform branches.
  // WHY: Hot-path Pragmatism—pre-allocated TypedArrays prevent sample-loop GC stalls and never escape `synthKuda`.
  const oral_right_wave = new Float64Array(oral_tract_section_count);
  const oral_left_wave = new Float64Array(oral_tract_section_count);
  const oral_next_right_wave = new Float64Array(oral_tract_section_count);
  const oral_next_left_wave = new Float64Array(oral_tract_section_count);
  const nasal_right_wave = new Float64Array(nasal_tract_section_count);
  const nasal_left_wave = new Float64Array(nasal_tract_section_count);
  const nasal_next_right_wave = new Float64Array(nasal_tract_section_count);
  const nasal_next_left_wave = new Float64Array(nasal_tract_section_count);
  const sinus_right_wave = new Float64Array(sinus_branch_section_count);
  const sinus_left_wave = new Float64Array(sinus_branch_section_count);
  const piriform_right_wave = new Float64Array(piriform_fossa_section_count);
  const piriform_left_wave = new Float64Array(piriform_fossa_section_count);

  const nasal_area_sections = new Float64Array(nasal_tract_section_count);
  for (let nasal_idx = 0; nasal_idx < nasal_tract_section_count; nasal_idx++) {
    nasal_area_sections[nasal_idx] = nasal_idx < 4 ? 1.3 : nasal_idx < 11 ? 2.4 : nasal_idx < 17 ? 1.8 : 0.55;
  }
  const nasal_reflection_coeffs = new Float64Array(nasal_tract_section_count - 1);
  for (let nasal_idx = 0; nasal_idx < nasal_tract_section_count - 1; nasal_idx++) {
    nasal_reflection_coeffs[nasal_idx] = (nasal_area_sections[nasal_idx] - nasal_area_sections[nasal_idx + 1])
      / (nasal_area_sections[nasal_idx] + nasal_area_sections[nasal_idx + 1]);
  }

  const oral_area_sections = new Float64Array(oral_tract_section_count);
  const oral_reflection_coeffs = new Float64Array(oral_tract_section_count - 1);
  const raw_pcm_44k = new Float32Array(base_sample_count);

  let glottal_phase = 0.0;
  let glottal_return_lp1 = 0.0;
  let glottal_return_lp2 = 0.0;
  let cycle_jitter = 0.0;
  let cycle_shimmer = 0.0;
  let cycle_mucosal_mod = 0.0;
  let cycle_tp_mod = 0.0;
  let lip_radiation_state = 0.0;
  let nostril_radiation_state = 0.0;
  let viscous_lp1 = 0.0;
  let viscous_lp2 = 0.0;
  let breath_hp1 = 0.0;
  let breath_hp2 = 0.0;
  let breath_lp1 = 0.0;
  let breath_lp2 = 0.0;
  let breath_noise_prev = 0.0;
  let breath_hp1_prev = 0.0;
  let warm_breath_hp = 0.0;
  let warm_breath_noise_prev = 0.0;
  let warm_breath_lp1 = 0.0;
  let warm_breath_lp2 = 0.0;
  let warm_breath_lp3 = 0.0;
  let intraoral_pressure = 0.0;
  let alv_sib_hp1 = 0.0;
  let alv_sib_hp2 = 0.0;
  let alv_sib_hp3 = 0.0;
  let alv_sib_prev0 = 0.0;
  let alv_sib_prev1 = 0.0;
  let alv_sib_prev2 = 0.0;
  let alv_sib_lp1 = 0.0;
  let alv_sib_lp2 = 0.0;
  let pal_sib_hp1 = 0.0;
  let pal_sib_hp2 = 0.0;
  let pal_sib_hp3 = 0.0;
  let pal_sib_prev0 = 0.0;
  let pal_sib_prev1 = 0.0;
  let pal_sib_prev2 = 0.0;
  let pal_sib_lp1 = 0.0;
  let pal_sib_lp2 = 0.0;
  let burst_hp = 0.0;
  let burst_prev = 0.0;
  let burst_lp1 = 0.0;
  let burst_lp2 = 0.0;
  let wall_lp1 = 0.0;
  let wall_lp2 = 0.0;
  let room_noise_lp1 = 0.0;
  let room_noise_lp2 = 0.0;

  const wall_loss_factor = 0.9980;
  const cheek_loss_factor = 0.9970;
  const epilarynx_loss_factor = 0.9982;
  const nasal_loss_factor = 0.9920;
  const waveguide_sample_rate_hz = 2 * SR;
  const samples_per_frame = frame_period_sec * SR;

  for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
    const fractional_frame_pos = sample_idx / samples_per_frame;
    const frame0_idx = Math.min(frame_count - 1, Math.floor(fractional_frame_pos));
    const frame1_idx = Math.min(frame_count - 1, frame0_idx + 1);
    const frame_blend = fractional_frame_pos - frame0_idx;

    const area_frame0 = A_tr[frame0_idx];
    const area_frame1 = A_tr[frame1_idx];
    for (let section_idx = 0; section_idx < oral_tract_section_count; section_idx++) {
      oral_area_sections[section_idx] = area_frame0[section_idx] + (area_frame1[section_idx] - area_frame0[section_idx]) * frame_blend;
    }
    for (let section_idx = 0; section_idx < oral_tract_section_count - 1; section_idx++) {
      oral_reflection_coeffs[section_idx] = (oral_area_sections[section_idx] - oral_area_sections[section_idx + 1])
        / (oral_area_sections[section_idx] + oral_area_sections[section_idx + 1]);
    }

    const current_f0_hz = f0_fr[frame0_idx] + (f0_fr[frame1_idx] - f0_fr[frame0_idx]) * frame_blend;
    const voicing_level = voSm[frame0_idx] + (voSm[frame1_idx] - voSm[frame0_idx]) * frame_blend;
    const current_rd = rdSm[frame0_idx] + (rdSm[frame1_idx] - rdSm[frame0_idx]) * frame_blend;
    const chink_amplitude = chinkSm[frame0_idx] + (chinkSm[frame1_idx] - chinkSm[frame0_idx]) * frame_blend;
    const lung_pressure = pLungSm[frame0_idx] + (pLungSm[frame1_idx] - pLungSm[frame0_idx]) * frame_blend;
    const velum_area = velSm[frame0_idx] + (velSm[frame1_idx] - velSm[frame0_idx]) * frame_blend;
    const alv_sibilant_level = sibAlvFricSm[frame0_idx] + (sibAlvFricSm[frame1_idx] - sibAlvFricSm[frame0_idx]) * frame_blend;
    const pal_sibilant_level = sibPalFricSm[frame0_idx] + (sibPalFricSm[frame1_idx] - sibPalFricSm[frame0_idx]) * frame_blend;
    const broadband_fric_level = broadFricSm[frame0_idx] + (broadFricSm[frame1_idx] - broadFricSm[frame0_idx]) * frame_blend;
    const glottal_fric_level = glotFricSm[frame0_idx] + (glotFricSm[frame1_idx] - glotFricSm[frame0_idx]) * frame_blend;
    const burst_level = burstSm[frame0_idx] + (burstSm[frame1_idx] - burstSm[frame0_idx]) * frame_blend;
    const labial_pop_level = labPopSm[frame0_idx] + (labPopSm[frame1_idx] - labPopSm[frame0_idx]) * frame_blend;
    const stop_weight = stopSm[frame0_idx] + (stopSm[frame1_idx] - stopSm[frame0_idx]) * frame_blend;
    const sigh_level = sighSm[frame0_idx] + (sighSm[frame1_idx] - sighSm[frame0_idx]) * frame_blend;
    const injection_section = fricJ_tr[frame0_idx];

    intraoral_pressure = intraoral_pressure * (1.0 - 0.008 * stop_weight - 0.025 * (1.0 - stop_weight))
      + 0.008 * stop_weight * Math.min(1.0, lung_pressure);
    const burst_drive = burst_level * 0.48 + (1.0 - stop_weight) * intraoral_pressure * 0.06;

    // WHAT: Map Fant (1995) Rd waveshape parameter into open quotient (oq), speed quotient factor (rkp), peak phase (tp), and return constants.
    // WHY: Provides unified voice-quality control from pressed modal phonation to breathy phrase endings.
    const open_quotient = Math.max(0.66, Math.min(0.86, 0.49 + 0.16 * current_rd));
    const asymmetry_rkp = Math.max(0.32, Math.min(0.55, (22.0 + 13.0 * current_rd) * 0.01));
    const peak_phase = Math.max(0.28, Math.min(open_quotient - 0.08, (open_quotient / (1.0 + asymmetry_rkp)) * (1.0 + 0.10 * cycle_tp_mod)));
    const closure_phase = open_quotient;
    const return_tau1 = Math.max(0.0090, Math.min(0.046, (0.0096 + 0.0092 * Math.max(0, current_rd - 1.1) + 0.022 * sigh_level) * (1.0 + 0.34 * cycle_mucosal_mod)));
    const return_tau2 = 0.0049;

    // WHAT: Compute Flanagan (1972) circular-piston radiation filter pole and exit gain at the lips and nostrils.
    // WHY: Larger mouth opening shifts lip radiation cutoff lower and increases radiated acoustic gain proportional to sqrt(area).
    const lip_area_cm2 = Math.max(0.015, oral_area_sections[oral_tract_section_count - 1]);
    const lip_radius_cm = Math.sqrt(lip_area_cm2 / Math.PI);
    const lip_radiation_cutoff_hz = Math.min(18000.0, 4100.0 / Math.max(0.24, lip_radius_cm));
    const lip_radiation_gain = Math.sqrt(lip_area_cm2 / 3.0);
    const lip_radiation_pole = Math.exp(-2.0 * Math.PI * lip_radiation_cutoff_hz / waveguide_sample_rate_hz);
    const nostril_radiation_pole = Math.exp(-2.0 * Math.PI * 5600.0 / waveguide_sample_rate_hz);

    const sinus_coupling_area_cm2 = 0.18;
    const velum_gate_gain = Math.min(1.0, velum_area / 0.12);

    let accumulated_sub_sample = 0.0;

    for (let substep_idx = 0; substep_idx < 2; substep_idx++) {
      const period_ticks = waveguide_sample_rate_hz / Math.max(70.0, current_f0_hz * (1.0 + 0.0148 * cycle_jitter));
      glottal_phase += 1.0 / period_ticks;
      if (glottal_phase >= 1.0) {
        glottal_phase -= 1.0;
        const jitter_rand = (synthesis_rng.random() + synthesis_rng.random() + synthesis_rng.random() - 1.5) * 0.85;
        const mucosal_rand = (synthesis_rng.random() + synthesis_rng.random() + synthesis_rng.random() - 1.5) * 0.85;
        const tp_rand = (synthesis_rng.random() + synthesis_rng.random() + synthesis_rng.random() - 1.5) * 0.85;
        cycle_jitter = 0.40 * cycle_jitter + 0.91 * jitter_rand;
        cycle_mucosal_mod = 0.30 * cycle_mucosal_mod + 0.95 * mucosal_rand;
        cycle_tp_mod = 0.30 * cycle_tp_mod + 0.95 * tp_rand;
        cycle_shimmer = 0.46 * cycle_shimmer + 0.88 * (synthesis_rng.random() - 0.5) * 0.068;
      }

      let glottal_pulse = 0.0;
      if (glottal_phase < closure_phase) {
        const bernoulli_flow = glottal_phase < peak_phase
          ? 0.5 * (1.0 - Math.cos(Math.PI * glottal_phase / peak_phase))
          : 1.0 - Math.pow((glottal_phase - peak_phase) / Math.max(1e-6, closure_phase - peak_phase), bernS);
        const chink_leakage = chink_amplitude * Math.sin(Math.PI * glottal_phase / closure_phase);
        glottal_pulse = bernoulli_flow + chink_leakage;
      }
      const return_pole1 = Math.exp(-1.0 / (return_tau1 * period_ticks));
      const return_pole2 = Math.exp(-1.0 / (return_tau2 * period_ticks));
      glottal_return_lp1 = (1.0 - return_pole1) * glottal_pulse + return_pole1 * glottal_return_lp1;
      glottal_return_lp2 = (1.0 - return_pole2) * glottal_return_lp1 + return_pole2 * glottal_return_lp2;

      const supraglottal_load = Math.tanh(oral_left_wave[0] * 1.3);
      const glottal_volume_velocity = voicing_level * lung_pressure * (1.0 + cycle_shimmer) * glottal_return_lp2 * (1.0 - 0.08 * supraglottal_load);

      const breath_white_noise = synthesis_rng.uniform(-1.0, 1.0);
      const breath_hp_stage1 = 0.72 * (breath_hp1 + breath_white_noise - breath_noise_prev);
      breath_noise_prev = breath_white_noise;
      breath_hp1 = breath_hp_stage1;
      const breath_hp_stage2 = 0.72 * (breath_hp2 + breath_hp_stage1 - breath_hp1_prev);
      breath_hp1_prev = breath_hp_stage1;
      breath_hp2 = breath_hp_stage2;
      breath_lp1 = 0.14 * breath_hp_stage2 + 0.86 * breath_lp1;
      breath_lp2 = 0.14 * breath_lp1 + 0.86 * breath_lp2;

      const warm_white_noise = synthesis_rng.uniform(-1.0, 1.0);
      const warm_hp_stage = 0.92 * (warm_breath_hp + warm_white_noise - warm_breath_noise_prev);
      warm_breath_noise_prev = warm_white_noise;
      warm_breath_hp = warm_hp_stage;
      warm_breath_lp1 = 0.14 * warm_hp_stage + 0.86 * warm_breath_lp1;
      warm_breath_lp2 = 0.14 * warm_breath_lp1 + 0.86 * warm_breath_lp2;
      warm_breath_lp3 = 0.14 * warm_breath_lp2 + 0.86 * warm_breath_lp3;

      const glottal_open_modulation = 0.26 + 0.74 * Math.min(1.4, glottal_return_lp2);
      const breathiness_multiplier = 1.0 + 2.1 * sigh_level + 0.34 * Math.max(0, current_rd - 1.45);
      const voiceless_h_aspiration = (1.0 - voicing_level) * glottal_fric_level * 1.50 * (0.72 * warm_breath_lp3 + 0.28 * breath_lp2);
      const glottal_jet_noise = voicing_level * lung_pressure * glottal_open_modulation * breathiness_multiplier
        * (asp * breath_lp2 * 0.44 + aspMid * warm_breath_lp3 * 0.78) + voiceless_h_aspiration;

      const glottal_reflection = 0.920 - 0.130 * voicing_level * Math.min(1.2, glottal_return_lp2);
      oral_next_right_wave[0] = (glottal_volume_velocity + glottal_jet_noise) + glottal_reflection * oral_left_wave[0];

      // Calibrated young-female 16kHz-safe aerodynamic turbulence:
      // 1) s/z/ts @ 6.4-6.8 kHz (sH=0.67, sL=0.26 -> <5% 3kHz leak)
      const turbulence_white_noise = synthesis_rng.uniform(-1.0, 1.0);
      const alv_stage1 = 0.67 * (alv_sib_hp1 + turbulence_white_noise - alv_sib_prev0);
      alv_sib_prev0 = turbulence_white_noise;
      alv_sib_hp1 = alv_stage1;
      const alv_stage2 = 0.67 * (alv_sib_hp2 + alv_stage1 - alv_sib_prev1);
      alv_sib_prev1 = alv_stage1;
      alv_sib_hp2 = alv_stage2;
      const alv_stage3 = 0.67 * (alv_sib_hp3 + alv_stage2 - alv_sib_prev2);
      alv_sib_prev2 = alv_stage2;
      alv_sib_hp3 = alv_stage3;
      alv_sib_lp1 = 0.26 * alv_stage3 + 0.74 * alv_sib_lp1;
      alv_sib_lp2 = 0.26 * alv_sib_lp1 + 0.74 * alv_sib_lp2;

      // 2) Young-female sh/ch/j @ 4.35-4.55 kHz (pH=0.75, pL=0.20 -> zero <2.5kHz leak!)
      const pal_stage1 = 0.75 * (pal_sib_hp1 + turbulence_white_noise - pal_sib_prev0);
      pal_sib_prev0 = turbulence_white_noise;
      pal_sib_hp1 = pal_stage1;
      const pal_stage2 = 0.75 * (pal_sib_hp2 + pal_stage1 - pal_sib_prev1);
      pal_sib_prev1 = pal_stage1;
      pal_sib_hp2 = pal_stage2;
      const pal_stage3 = 0.75 * (pal_sib_hp3 + pal_stage2 - pal_sib_prev2);
      pal_sib_prev2 = pal_stage2;
      pal_sib_hp3 = pal_stage3;
      pal_sib_lp1 = 0.20 * pal_stage3 + 0.80 * pal_sib_lp1;
      pal_sib_lp2 = 0.20 * pal_sib_lp1 + 0.80 * pal_sib_lp2;

      // 3) Warm broadband plosive release transient (NEVER leaks into sibilants!)
      const burst_hp_stage = 0.94 * (burst_hp + turbulence_white_noise - burst_prev);
      burst_prev = turbulence_white_noise;
      burst_hp = burst_hp_stage;
      burst_lp1 = 0.11 * burst_hp_stage + 0.89 * burst_lp1;
      burst_lp2 = 0.15 * burst_lp1 + 0.85 * burst_lp2;

      const sibilant_dipole = 0.50 * (alv_sibilant_level * (alv_sib_lp2 * 1.22) + pal_sibilant_level * (pal_sib_lp2 * 1.28));
      const burst_noise_mix = (injection_section === 27)
        ? (burst_lp2 * 0.88 + pal_sib_lp2 * 0.24 + alv_sib_lp2 * 0.14)
        : (burst_lp2 * 1.22);
      const broadband_dipole = 0.50 * (broadband_fric_level * (burst_lp2 * 1.85) + burst_drive * burst_noise_mix);
      const turbulence_dipole = (injection_section > 4) ? (sibilant_dipole + broadband_dipole) : 0.0;
      const forward_injection_fraction = (alv_sibilant_level + pal_sibilant_level) > 0.15 ? 0.95 : 0.72;

      // WHAT: Propagate forward and backward traveling pressure waves across all 4 waveguide branches.
      // WHY: 3-port pressure-conserving junctions couple piriform fossa, velum->nasal tract, and paranasal sinuses into the oral lattice.
      for (let section_idx = 0; section_idx < oral_tract_section_count - 1; section_idx++) {
        const local_wall_loss = section_idx <= 3 ? epilarynx_loss_factor : (section_idx >= 10 && section_idx <= 24 ? cheek_loss_factor : wall_loss_factor);
        if (section_idx === piriform_junction_section_index) {
          const area_upstream = oral_area_sections[section_idx];
          const area_downstream = oral_area_sections[section_idx + 1];
          const area_branch = 0.25;
          const pressure_upstream = oral_right_wave[section_idx];
          const pressure_downstream = oral_left_wave[section_idx + 1];
          const pressure_branch = piriform_left_wave[0];
          const junction_pressure = 2.0 * (area_upstream * pressure_upstream + area_downstream * pressure_downstream + area_branch * pressure_branch)
            / (area_upstream + area_downstream + area_branch);
          oral_next_left_wave[section_idx] = (junction_pressure - pressure_upstream) * wall_loss_factor;
          oral_next_right_wave[section_idx + 1] = (junction_pressure - pressure_downstream) * wall_loss_factor;
          const piriform_input = (junction_pressure - pressure_branch) * 0.95;
          for (let branch_idx = piriform_fossa_section_count - 1; branch_idx > 0; branch_idx--) piriform_right_wave[branch_idx] = piriform_right_wave[branch_idx - 1] * 0.95;
          piriform_right_wave[0] = piriform_input;
          for (let branch_idx = 0; branch_idx < piriform_fossa_section_count - 1; branch_idx++) piriform_left_wave[branch_idx] = piriform_left_wave[branch_idx + 1] * 0.95;
          piriform_left_wave[piriform_fossa_section_count - 1] = piriform_right_wave[piriform_fossa_section_count - 1] * 0.85;
        } else if (section_idx === velum_junction_section_index) {
          const area_upstream = oral_area_sections[section_idx];
          const area_downstream = oral_area_sections[section_idx + 1];
          const area_branch = Math.max(0.0, velum_area);
          const pressure_upstream = oral_right_wave[section_idx];
          const pressure_downstream = oral_left_wave[section_idx + 1];
          const pressure_branch = nasal_left_wave[0];
          const junction_pressure = 2.0 * (area_upstream * pressure_upstream + area_downstream * pressure_downstream + area_branch * pressure_branch)
            / (area_upstream + area_downstream + area_branch);
          oral_next_left_wave[section_idx] = (junction_pressure - pressure_upstream) * cheek_loss_factor;
          oral_next_right_wave[section_idx + 1] = (junction_pressure - pressure_downstream) * cheek_loss_factor;
          nasal_next_right_wave[0] = velum_gate_gain * (junction_pressure - pressure_branch) * nasal_loss_factor;
        } else if (section_idx === sinus_junction_section_index) {
          const area_upstream = oral_area_sections[section_idx];
          const area_downstream = oral_area_sections[section_idx + 1];
          const area_branch = sinus_coupling_area_cm2;
          const pressure_upstream = oral_right_wave[section_idx];
          const pressure_downstream = oral_left_wave[section_idx + 1];
          const pressure_branch = sinus_left_wave[0];
          const junction_pressure = 2.0 * (area_upstream * pressure_upstream + area_downstream * pressure_downstream + area_branch * pressure_branch)
            / (area_upstream + area_downstream + area_branch);
          oral_next_left_wave[section_idx] = (junction_pressure - pressure_upstream) * cheek_loss_factor;
          oral_next_right_wave[section_idx + 1] = (junction_pressure - pressure_downstream) * cheek_loss_factor;
          const sinus_input = (junction_pressure - pressure_branch) * 0.992;
          for (let branch_idx = sinus_branch_section_count - 1; branch_idx > 0; branch_idx--) sinus_right_wave[branch_idx] = sinus_right_wave[branch_idx - 1] * 0.992;
          sinus_right_wave[0] = sinus_input;
          for (let branch_idx = 0; branch_idx < sinus_branch_section_count - 1; branch_idx++) sinus_left_wave[branch_idx] = sinus_left_wave[branch_idx + 1] * 0.992;
          sinus_left_wave[sinus_branch_section_count - 1] = sinus_right_wave[sinus_branch_section_count - 1] * 0.90;
        } else {
          const scattering_delta = oral_reflection_coeffs[section_idx] * (oral_right_wave[section_idx] - oral_left_wave[section_idx + 1]);
          oral_next_right_wave[section_idx + 1] = (oral_right_wave[section_idx] + scattering_delta) * local_wall_loss;
          oral_next_left_wave[section_idx] = (oral_left_wave[section_idx + 1] + scattering_delta) * local_wall_loss;
        }
        if (section_idx === injection_section && turbulence_dipole !== 0.0) {
          oral_next_right_wave[section_idx + 1] += forward_injection_fraction * turbulence_dipole;
          oral_next_left_wave[section_idx] -= (1.0 - forward_injection_fraction) * turbulence_dipole;
        }
      }

      for (let nasal_idx = 0; nasal_idx < nasal_tract_section_count - 1; nasal_idx++) {
        const nasal_scatter_delta = nasal_reflection_coeffs[nasal_idx] * (nasal_right_wave[nasal_idx] - nasal_left_wave[nasal_idx + 1]);
        nasal_next_right_wave[nasal_idx + 1] = (nasal_right_wave[nasal_idx] + nasal_scatter_delta) * nasal_loss_factor;
        nasal_next_left_wave[nasal_idx] = (nasal_left_wave[nasal_idx + 1] + nasal_scatter_delta) * nasal_loss_factor;
      }
      const nostril_incident_wave = nasal_right_wave[nasal_tract_section_count - 1];
      nostril_radiation_state = (1.0 - nostril_radiation_pole) * nostril_incident_wave + nostril_radiation_pole * nostril_radiation_state;
      const nostril_reflected_wave = -0.988 * nostril_radiation_state;
      nasal_next_left_wave[nasal_tract_section_count - 1] = nostril_reflected_wave;
      const radiated_nostril_pressure = (nostril_incident_wave + nostril_reflected_wave)
        * Math.sqrt(nasal_area_sections[nasal_tract_section_count - 1] / 3.0) * 1.15;

      const lip_incident_wave = oral_right_wave[oral_tract_section_count - 1];
      lip_radiation_state = (1.0 - lip_radiation_pole) * lip_incident_wave + lip_radiation_pole * lip_radiation_state;
      const lip_reflected_wave = -0.992 * lip_radiation_state;
      oral_next_left_wave[oral_tract_section_count - 1] = lip_reflected_wave;
      const radiated_lip_pressure = (lip_incident_wave + lip_reflected_wave) * lip_radiation_gain + labial_pop_level * burst_lp2 * 0.30;

      const pharyngeal_pressure = 0.5 * (oral_right_wave[5] + oral_left_wave[5]);
      wall_lp1 = 0.020 * pharyngeal_pressure + 0.980 * wall_lp1;
      wall_lp2 = 0.020 * wall_lp1 + 0.980 * wall_lp2;
      const radiated_wall_pressure = stop_weight * voicing_level * wall_lp2 * 0.048;

      for (let section_idx = 0; section_idx < oral_tract_section_count; section_idx++) {
        oral_right_wave[section_idx] = oral_next_right_wave[section_idx];
        oral_left_wave[section_idx] = oral_next_left_wave[section_idx];
      }
      for (let nasal_idx = 0; nasal_idx < nasal_tract_section_count; nasal_idx++) {
        nasal_right_wave[nasal_idx] = nasal_next_right_wave[nasal_idx];
        nasal_left_wave[nasal_idx] = nasal_next_left_wave[nasal_idx];
      }

      const total_radiated_pressure = radiated_lip_pressure + radiated_nostril_pressure + radiated_wall_pressure;
      viscous_lp1 = 0.50 * total_radiated_pressure + 0.50 * viscous_lp1;
      viscous_lp2 = 0.50 * viscous_lp1 + 0.50 * viscous_lp2;
      accumulated_sub_sample += 0.5 * viscous_lp2;
    }

    raw_pcm_44k[sample_idx] = accumulated_sub_sample;
  }

  // WHAT: Remove DC offset using a 1st-order high-pass filter.
  // WHY: Prevents low-frequency drift from asymmetric glottal flow pulses.
  let dc_prev_input = 0;
  let dc_prev_output = 0;
  for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
    const dc_removed = raw_pcm_44k[sample_idx] - dc_prev_input + 0.993 * dc_prev_output;
    dc_prev_input = raw_pcm_44k[sample_idx];
    dc_prev_output = dc_removed;
    raw_pcm_44k[sample_idx] = dc_removed;
  }

  // WHAT: Apply 3 cascaded slowly modulated all-pass phase dispersion stages.
  // WHY: Emulates 3D soft-tissue vocal-tract wall dispersion without altering the magnitude spectrum.
  for (const [ap_base, ap_mod_depth, ap_mod_freq_hz, ap_initial_phase] of [[0.46, 0.25, 5.1, 0.3], [-0.40, 0.22, 7.3, 1.8], [0.28, 0.18, 9.7, 3.1]]) {
    let ap_prev_input = 0.0;
    let ap_prev_output = 0.0;
    for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
      const frame_idx = Math.min(frame_count - 1, Math.floor(sample_idx / samples_per_frame));
      const time_sec = sample_idx / SR;
      const ap_coeff = Math.max(
        -0.78,
        Math.min(0.78, ap_base + 0.08 * Math.tanh((A_tr[frame_idx][24] - 2.4) * 0.5) + ap_mod_depth * Math.sin(2 * Math.PI * ap_mod_freq_hz * time_sec + ap_initial_phase))
      );
      const current_input = raw_pcm_44k[sample_idx];
      const current_output = ap_coeff * current_input + ap_prev_input - ap_coeff * ap_prev_output;
      ap_prev_input = current_input;
      ap_prev_output = current_output;
      raw_pcm_44k[sample_idx] = current_output;
    }
  }

  // WHAT: Apply gentle dynamic RMS leveling anchored to voiced non-sigh frames.
  // WHY: Balances consonant-to-vowel and phrase-to-phrase loudness without hard compression artifacts.
  {
    const rms_window_samples = Math.trunc(0.065 * SR);
    const sliding_rms_values = new Float64Array(base_sample_count);
    let sliding_sq_sum = 0.0;
    for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
      sliding_sq_sum += raw_pcm_44k[sample_idx] * raw_pcm_44k[sample_idx];
      if (sample_idx >= rms_window_samples) sliding_sq_sum -= raw_pcm_44k[sample_idx - rms_window_samples] * raw_pcm_44k[sample_idx - rms_window_samples];
      sliding_rms_values[sample_idx] = Math.sqrt(Math.max(0, sliding_sq_sum) / Math.min(sample_idx + 1, rms_window_samples));
    }
    const sorted_voiced_rms_array = voicedBool
      .map((is_voiced, frame_idx) => (is_voiced && sighSm[frame_idx] < 0.2)
        ? sliding_rms_values[Math.min(base_sample_count - 1, Math.trunc((frame_idx + 0.5) * frame_period_sec * SR))]
        : null)
      .filter((rms_value) => rms_value !== null)
      .toSorted((left_val, right_val) => left_val - right_val);
    const reference_rms = sorted_voiced_rms_array.length
      ? sorted_voiced_rms_array[Math.floor(sorted_voiced_rms_array.length * 0.65)]
      : 0.1;
    let smoothed_gain = 1.0;
    for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
      const frame_idx = Math.min(frame_count - 1, Math.floor(sample_idx / samples_per_frame));
      const active_speech_weight = Math.min(1.0, voSm[frame_idx] + 0.85 * fricSm[frame_idx]) * (1.0 - 0.72 * sighSm[frame_idx]);
      const target_ratio = Math.min(1.65, Math.max(0.76, reference_rms / (sliding_rms_values[sample_idx] + 0.24 * reference_rms)));
      const target_gain = 1.0 + 0.26 * active_speech_weight * (target_ratio - 1.0);
      smoothed_gain = 0.9985 * smoothed_gain + 0.0015 * target_gain;
      raw_pcm_44k[sample_idx] *= smoothed_gain;
    }
  }

  // WHAT: Peak/RMS normalize and blend a faint room-tone noise floor with edge fade-in/out.
  // WHY: Eliminates digital zero-floor clicks during pauses and ensures safe headroom before resampling.
  const normalized_pcm_44k = new Float32Array(base_sample_count);
  let peak_amplitude = 0;
  let total_sq_sum = 0;
  for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
    const abs_sample = Math.abs(raw_pcm_44k[sample_idx]);
    if (abs_sample > peak_amplitude) peak_amplitude = abs_sample;
    total_sq_sum += raw_pcm_44k[sample_idx] * raw_pcm_44k[sample_idx];
  }
  const raw_rms = Math.sqrt(total_sq_sum / base_sample_count);
  const normalization_gain = peak_amplitude > 1e-9 ? Math.min(0.85 / peak_amplitude, 0.082 / Math.max(1e-6, raw_rms)) : 0.0;
  const edge_fade_samples = Math.min(Math.trunc(0.15 * SR), Math.floor(base_sample_count / 4));
  for (let sample_idx = 0; sample_idx < base_sample_count; sample_idx++) {
    const room_white_noise = synthesis_rng.uniform(-1.0, 1.0);
    room_noise_lp1 = 0.90 * room_noise_lp1 + 0.10 * room_white_noise;
    room_noise_lp2 = 0.82 * room_noise_lp2 + 0.18 * room_noise_lp1;
    const edge_window = sample_idx < edge_fade_samples
      ? (sample_idx / edge_fade_samples)
      : (base_sample_count - 1 - sample_idx < edge_fade_samples ? ((base_sample_count - 1 - sample_idx) / edge_fade_samples) : 1.0);
    normalized_pcm_44k[sample_idx] = raw_pcm_44k[sample_idx] * normalization_gain + 0.0018 * edge_window * room_noise_lp2;
  }

  let final_samples = normalized_pcm_44k;
  if (srOut !== SR) {
    const anti_aliased_source = srOut < SR ? applyAntiAliasLpf(normalized_pcm_44k, SR, srOut * 0.46) : normalized_pcm_44k;
    const output_sample_count = Math.max(1, Math.round(base_sample_count * srOut / SR));
    final_samples = new Float32Array(output_sample_count);
    const sample_rate_ratio = SR / srOut;
    for (let output_idx = 0; output_idx < output_sample_count; output_idx++) {
      const source_pos = output_idx * sample_rate_ratio;
      const base_idx = Math.min(base_sample_count - 1, Math.floor(source_pos));
      const interp_frac = source_pos - base_idx;
      final_samples[output_idx] = anti_aliased_source[base_idx] * (1 - interp_frac)
        + anti_aliased_source[Math.min(base_sample_count - 1, base_idx + 1)] * interp_frac;
    }
  }

  return { samples: final_samples, sr: srOut, wav: encodeWav(final_samples, srOut) };
}


// CLI entrypoint (Node.js only; completely skipped in browsers):
// node kuda.mjs [--lang ja|en-nz] [--preset kawaii|amae|genki] [--sr 24000|44100] [--flat 305] [--json] -o out.wav "text"
if (typeof process !== "undefined" && process.versions?.node && process.argv?.[1]) {
  const { pathToFileURL } = await import("node:url");
  if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const fs = await import("node:fs");
    const cli_arguments = process.argv.slice(2);
    const json_mode_enabled = cli_arguments.includes("--json");

    // WHAT: Emit structured CLI payloads following the 4-bucket agent contract (0=ok, 1=domain, 2=env/IO, 3=usage).
    // WHY: Allows automated agent callers to distinguish invocation typos, IO failures, and synthesis errors without blind retries.
    const emitCliOutcome = (exit_code, payload, human_message) => {
      if (json_mode_enabled) {
        process.stdout.write(JSON.stringify(payload) + "\n");
      } else if (exit_code === 0) {
        console.log(human_message);
      } else {
        console.error(human_message);
      }
      process.exit(exit_code);
    };

    const parsed_cli = (() => {
      let out_path = "kuda_out.wav";
      let lang_code = "ja";
      let preset_name = "kawaii";
      let sample_rate_out = 24000;
      let flat_hz = null;
      let show_help = false;
      let collected_text_parts = [];
      let parse_error = null;

      for (let arg_idx = 0; arg_idx < cli_arguments.length; arg_idx++) {
        const arg_token = cli_arguments[arg_idx];
        if (arg_token === "--json") continue;
        if (arg_token === "-h" || arg_token === "--help") {
          show_help = true;
          break;
        }
        if (arg_token === "-o" || arg_token === "--out") {
          if (arg_idx + 1 >= cli_arguments.length || !cli_arguments[arg_idx + 1]) {
            parse_error = `Missing output path after ${arg_token}`;
            break;
          }
          out_path = cli_arguments[++arg_idx];
        } else if (arg_token === "--lang") {
          const next_lang = cli_arguments[++arg_idx];
          if (next_lang !== "ja" && next_lang !== "en-nz") {
            parse_error = `Invalid --lang "${next_lang || ""}". Expected one of: ja, en-nz`;
            break;
          }
          lang_code = next_lang;
        } else if (arg_token === "--preset") {
          const next_preset = cli_arguments[++arg_idx];
          if (!next_preset || !KUDA_PRESETS[next_preset]) {
            parse_error = `Invalid --preset "${next_preset || ""}". Expected one of: ${Object.keys(KUDA_PRESETS).join(", ")}`;
            break;
          }
          preset_name = next_preset;
        } else if (arg_token === "--sr") {
          const parsed_sr = Number(cli_arguments[++arg_idx]);
          if (!Number.isFinite(parsed_sr) || parsed_sr <= 0) {
            parse_error = "Invalid --sr value; expected a positive sample rate in Hz (e.g. 24000 or 44100)";
            break;
          }
          sample_rate_out = parsed_sr;
        } else if (arg_token === "--flat") {
          const parsed_flat = Number(cli_arguments[++arg_idx]);
          if (!Number.isFinite(parsed_flat) || parsed_flat <= 0) {
            parse_error = "Invalid --flat value; expected a positive frequency in Hz (e.g. 305)";
            break;
          }
          flat_hz = parsed_flat;
        } else if (arg_token.startsWith("-")) {
          parse_error = `Unknown CLI flag: ${arg_token}`;
          break;
        } else {
          collected_text_parts = [...collected_text_parts, arg_token];
        }
      }
      return { out_path, lang_code, preset_name, sample_rate_out, flat_hz, show_help, collected_text_parts, parse_error };
    })();

    const usage_line = 'Usage: node kuda.mjs [--lang ja|en-nz] [--preset kawaii|amae|genki] [--sr 24000|44100] [--flat Hz] [--json] -o out.wav "text"';
    if (parsed_cli.show_help) {
      emitCliOutcome(0, { ok: true, code: "OK", transient: false, usage: usage_line }, usage_line);
    }
    if (parsed_cli.parse_error) {
      emitCliOutcome(
        3,
        { ok: false, code: "CLI_USAGE_ERROR", transient: false, error: parsed_cli.parse_error, usage: usage_line },
        `${parsed_cli.parse_error}\n${usage_line}`
      );
    }

    const default_utterance = parsed_cli.lang_code === "en-nz"
      ? "Kia ora! Fish and chips, sweet as mate!"
      : "watashi, nihongo, chotto shaberemasu";
    const utterance_text = parsed_cli.collected_text_parts.join(" ") || default_utterance;
    let synthesis_result;
    try {
      synthesis_result = synthKuda(utterance_text, {
        lang: parsed_cli.lang_code,
        preset: parsed_cli.preset_name,
        srOut: parsed_cli.sample_rate_out,
        flatHz: parsed_cli.flat_hz,
      });
    } catch (synthesis_error) {
      const error_message = synthesis_error instanceof Error ? synthesis_error.message : String(synthesis_error);
      emitCliOutcome(1, { ok: false, code: "SYNTHESIS_ERROR", transient: false, error: error_message }, `Synthesis failed: ${error_message}`);
    }

    try {
      fs.writeFileSync(parsed_cli.out_path, synthesis_result.wav);
    } catch (io_error) {
      const error_message = io_error instanceof Error ? io_error.message : String(io_error);
      emitCliOutcome(
        2,
        { ok: false, code: "ENVIRONMENT_IO_ERROR", transient: true, outPath: parsed_cli.out_path, error: error_message },
        `Failed to write WAV file "${parsed_cli.out_path}": ${error_message}`
      );
    }

    const duration_seconds = Number((synthesis_result.samples.length / synthesis_result.sr).toFixed(2));
    emitCliOutcome(
      0,
      {
        ok: true,
        code: "OK",
        transient: false,
        lang: parsed_cli.lang_code,
        preset: parsed_cli.preset_name,
        sampleRateHz: synthesis_result.sr,
        outPath: parsed_cli.out_path,
        byteLength: synthesis_result.wav.byteLength,
        durationSeconds: duration_seconds,
      },
      `KUDA (${parsed_cli.lang_code}, ${parsed_cli.preset_name}, ${synthesis_result.sr}Hz): wrote ${parsed_cli.out_path} (${synthesis_result.wav.byteLength} bytes, ${duration_seconds.toFixed(2)}s)`
    );
  }
}
