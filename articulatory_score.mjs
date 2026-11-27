/**
 * articulatory_score.mjs — 5ms Articulatory, Aerodynamic, Glottal & F0 Trajectory Planner
 *
 * Pure functional trajectory planner shared across Japanese and New Zealand English modes.
 * Converts timed phonetic events into frame-by-frame vocal-tract area profiles, velopharyngeal gates,
 * 4-channel turbulence envelopes, Fant-LF Rd waveshapes, and micro-perturbed F0 contours.
 */
import {
  frame_period_ms,
  oral_tract_section_count,
  consonant_manner_dictionary,
  voiceless_consonant_set,
  voiced_obstruent_set,
  alveolar_sibilant_set,
  palatal_sibilant_set,
  consonant_constriction_dictionary,
  makeRng,
  smooth1,
  effPlace,
  buildVowelArea,
  buildConsPostures,
} from "./vocal_tract_geometry.mjs";
import { ACCENT_KAWAII, annotate, f0Rule, buildJapaneseEvents } from "./japanese_phonology.mjs";
import { buildNzeEvents, buildNzeF0Contour } from "./nze_phonology.mjs";

// WHAT: Convert Japanese or New Zealand English text into frame-by-frame (5ms) articulatory, aerodynamic, glottal, and F0 trajectories.
// WHY: Separates symbolic timing/phonological planning from the sample-rate digital waveguide loop in `synthKuda`.
export function buildScore(input_text, score_options = {}) {
  const {
    lang = "ja",
    rate = 1.0,
    pau_s = 0.24,
    flatHz = null,
    uta_hz = null,
    hz = 296.0,
    smile = 0.52,
    rd_base = 1.40,
    rd_tail = 2.14,
    scoop = 1.54,
    flatTiming = false,
    seed = 2024,
  } = score_options;

  const consonant_duration_dictionary = Object.freeze({
    "": 0, k: 0.072, g: 0.054, s: 0.106, z: 0.092, sh: 0.106, zh: 0.090, j: 0.094, t: 0.061, d: 0.055,
    ch: 0.104, ts: 0.098, n: 0.056, ng: 0.064, h: 0.074, f: 0.072, v: 0.060, th: 0.082, dh: 0.058,
    m: 0.058, y: 0.038, r: 0.032, r_en: 0.054, l: 0.056, w: 0.048, b: 0.048, p: 0.070,
  });

  const { events, total_duration_sec } = lang === "en-nz"
    ? buildNzeEvents(input_text, rate, pau_s, flatTiming, consonant_duration_dictionary)
    : buildJapaneseEvents(input_text, rate, pau_s, flatTiming, consonant_duration_dictionary);
  const frame_period_sec = frame_period_ms / 1000.0;
  const frame_count = Math.max(1, Math.ceil(total_duration_sec / frame_period_sec));

  const vowel_keys_array = lang === "en-nz"
    ? ["a", "i", "u", "e", "o", "", "IY", "IH", "EH", "AE", "AA", "AH", "OH", "AO", "UH", "UW", "ER", "AX"]
    : ["a", "i", "u", "e", "o", ""];
  const vowel_area_dictionary = Object.freeze(Object.fromEntries(
    vowel_keys_array.map((vowel_key) => [vowel_key, buildVowelArea(vowel_key, smile)])
  ));
  const default_vowel_key = lang === "en-nz" ? "AX" : "a";
  const consonant_posture_dictionary = buildConsPostures();

  // WHAT: Pre-allocate localized typed trajectory buffers for 5ms synthesis frames.
  // WHY: Hot-path typed arrays avoid GC churn while never escaping `buildScore` mutably.
  const A_tr = Array.from({ length: frame_count }, () => new Float64Array(oral_tract_section_count));
  const vel_tr = new Float64Array(frame_count);
  const vo_tr = new Float64Array(frame_count);
  const rd_tr = new Float64Array(frame_count);
  const chink_tr = new Float64Array(frame_count);
  const pLung_tr = new Float64Array(frame_count);
  const fric_tr = new Float64Array(frame_count);
  const sibAlvFric_tr = new Float64Array(frame_count);
  const sibPalFric_tr = new Float64Array(frame_count);
  const broadFric_tr = new Float64Array(frame_count);
  const glotFric_tr = new Float64Array(frame_count);
  const burst_tr = new Float64Array(frame_count);
  const labPop_tr = new Float64Array(frame_count);
  const fricJ_tr = new Int32Array(frame_count).fill(-1);
  const stop_tr = new Float64Array(frame_count);
  const sigh_tr = new Float64Array(frame_count);
  const scoop_tr = new Float64Array(frame_count);
  const lipPart_tr = new Float64Array(frame_count);
  const sibPalCav_tr = new Float64Array(frame_count);
  const voicedBool = new Array(frame_count).fill(false);

  // WHAT: Precompute O(N + E) frame-to-event index and nearest-vowel lookup tables.
  // WHY: Eliminates O(N * E) linear scans inside the frame loop.
  const event_count = events.length;
  const frame_event_indices = new Int32Array(frame_count).fill(-1);
  const next_vowel_from_event = new Array(event_count + 1).fill(null);
  const prev_vowel_up_to_event = new Array(event_count + 1).fill(null);
  for (let event_idx = event_count - 1; event_idx >= 0; event_idx--) {
    next_vowel_from_event[event_idx] = events[event_idx].v ? events[event_idx].v : next_vowel_from_event[event_idx + 1];
  }
  for (let event_idx = 0; event_idx < event_count; event_idx++) {
    prev_vowel_up_to_event[event_idx + 1] = events[event_idx].v ? events[event_idx].v : prev_vowel_up_to_event[event_idx];
  }
  const next_start_event_indices = new Int32Array(frame_count);
  {
    let event_cursor = 0;
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      const frame_sec = (frame_idx + 0.5) * frame_period_sec;
      while (event_cursor < event_count && events[event_cursor].e <= frame_sec) event_cursor++;
      frame_event_indices[frame_idx] = (event_cursor < event_count && frame_sec >= events[event_cursor].a) ? event_cursor : -1;
      next_start_event_indices[frame_idx] = event_cursor;
    }
  }

  const raw_tract_areas = Array.from({ length: oral_tract_section_count }, () => new Float64Array(frame_count));
  for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
    const frame_sec = (frame_idx + 0.5) * frame_period_sec;
    const active_event_idx = frame_event_indices[frame_idx];
    const active_event = active_event_idx >= 0 ? events[active_event_idx] : null;
    let target_vowel = default_vowel_key;
    let posture_key = null;
    let posture_weight = 0.0;
    let palatal_weight = 0.0;

    if (active_event) {
      if (active_event.v) target_vowel = active_event.v;
      else if (active_event.kind === "Q" || active_event.kind === "N") {
        const next_event = events[active_event_idx + 1];
        const prev_event = events[active_event_idx - 1];
        target_vowel = next_event?.v || prev_event?.v || default_vowel_key;
        if (active_event.kind === "N" && active_event.nPlace && consonant_posture_dictionary[active_event.nPlace]) {
          posture_key = active_event.nPlace;
          posture_weight = 0.72;
        }
      } else {
        target_vowel = next_vowel_from_event[active_event_idx + 1] || prev_vowel_up_to_event[active_event_idx] || default_vowel_key;
      }

      if (active_event.kind === "CV" && active_event.c) {
        const effective_place = effPlace(active_event.c, active_event.v, active_event.pal);
        const manner_kind = consonant_manner_dictionary[active_event.c];
        if (active_event.c === "y") {
          posture_key = "pal";
          posture_weight = frame_sec < active_event.cEnd ? 0.90 : Math.max(0, 0.90 * (1.0 - (frame_sec - active_event.cEnd) / 0.034));
        } else if (active_event.c === "w") {
          posture_key = "lab";
          posture_weight = frame_sec < active_event.cEnd ? 1.0 : Math.max(0, 1.0 - (frame_sec - active_event.cEnd) / 0.042);
        } else if (active_event.c === "l" || active_event.c === "r_en") {
          posture_key = active_event.c === "l" ? "l_clear" : "r_en";
          const glide_release_sec = active_event.c === "l" ? 0.036 : 0.042;
          posture_weight = frame_sec < active_event.cEnd ? 0.85 : Math.max(0, 0.85 * (1.0 - (frame_sec - active_event.cEnd) / glide_release_sec));
        } else if (manner_kind === "tap") {
          posture_key = "r";
          posture_weight = frame_sec < active_event.cEnd ? 0.85 : Math.max(0, 0.78 * Math.pow(Math.max(0, 1.0 - (frame_sec - active_event.cEnd) / 0.032), 1.3));
        } else if (effective_place && effective_place !== "glot" && consonant_posture_dictionary[effective_place]) {
          posture_key = effective_place;
          const is_alveolar = effective_place === "alv";
          const transition_sec = is_alveolar ? 0.026 : ((manner_kind === "stop" || manner_kind === "nas") ? 0.036 : 0.028);
          const peak_weight = is_alveolar ? 0.55 : ((manner_kind === "stop" || manner_kind === "nas") ? 0.76 : 0.62);
          if (frame_sec < active_event.cEnd) {
            posture_weight = peak_weight;
          } else {
            const release_progress = (frame_sec - active_event.cEnd) / transition_sec;
            posture_weight = release_progress < 1.0 ? peak_weight * Math.pow(1.0 - release_progress, 1.35) : 0.0;
          }
        }
        if (active_event.pal) {
          const already_palatal = effective_place === "pal";
          const is_back_vowel = active_event.v === "u" || active_event.v === "o";
          if (frame_sec < active_event.cEnd) {
            palatal_weight = (active_event.c === "r") ? 0.28 : (already_palatal && is_back_vowel ? 0.65 : 0.86);
          } else {
            const pal_duration = already_palatal ? (is_back_vowel ? 0.026 : 0.048) : 0.034;
            const pal_peak = already_palatal ? (is_back_vowel ? 0.50 : 0.88) : 0.82;
            const pal_progress = (frame_sec - active_event.cEnd) / pal_duration;
            palatal_weight = pal_progress < 1.0 ? pal_peak * Math.pow(1.0 - pal_progress, 1.25) : 0.0;
          }
        }
      }
    } else {
      const next_idx = next_start_event_indices[frame_idx];
      target_vowel = next_vowel_from_event[next_idx] || prev_vowel_up_to_event[next_idx] || default_vowel_key;
    }

    const base_vowel_areas = vowel_area_dictionary[target_vowel] || vowel_area_dictionary[default_vowel_key];
    const consonant_posture_areas = posture_key ? consonant_posture_dictionary[posture_key] : null;
    for (let section_index = 0; section_index < oral_tract_section_count; section_index++) {
      let blended_area = base_vowel_areas[section_index];
      if (consonant_posture_areas && posture_weight > 0.001) {
        blended_area = blended_area * (1.0 - posture_weight) + consonant_posture_areas[section_index] * posture_weight;
      }
      if (palatal_weight > 0.001) {
        blended_area = blended_area * (1.0 - palatal_weight) + vowel_area_dictionary.i[section_index] * palatal_weight;
      }
      raw_tract_areas[section_index][frame_idx] = blended_area;
    }
  }

  for (let section_index = 0; section_index < oral_tract_section_count; section_index++) {
    const smoothed_section_areas = smooth1(raw_tract_areas[section_index], 18);
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      const frame_sec = frame_idx * frame_period_sec;
      const organic_sway = 1.0 + (section_index <= 4 ? 0.095 : 0.030) * Math.sin(2 * Math.PI * (0.65 + 0.032 * section_index) * frame_sec + section_index * 0.72);
      A_tr[frame_idx][section_index] = Math.max(0.20, smoothed_section_areas[frame_idx] * organic_sway);
    }
  }

  const constriction_place_keys = Object.keys(consonant_constriction_dictionary);
  const constriction_amounts = Object.fromEntries(constriction_place_keys.map((place_key) => [place_key, new Array(frame_count).fill(0)]));
  const constriction_min_areas = Object.fromEntries(constriction_place_keys.map((place_key) => [place_key, new Array(frame_count).fill(2.0)]));

  // Keep open /a/ cleanly loudest so RQA LAM bestT stays on open /a/ (LAM <= 8%)!
  const vowel_lung_pressure_dictionary = Object.freeze({
    a: 1.12, o: 1.02, u: 1.06, i: 1.02, e: 1.08,
    IY: 1.02, IH: 1.04, EH: 1.06, AE: 1.08, AA: 1.12, AH: 1.08,
    OH: 1.06, AO: 1.04, UH: 1.04, UW: 1.04, ER: 1.06, AX: 0.98,
  });

  rd_tr.fill(rd_base);
  chink_tr.fill(0.36);
  for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
    const frame_sec = (frame_idx + 0.5) * frame_period_sec;
    const active_event_idx = frame_event_indices[frame_idx];
    const active_event = active_event_idx >= 0 ? events[active_event_idx] : null;
    if (!active_event || active_event.kind === "pau") {
      vo_tr[frame_idx] = 0.0;
      pLung_tr[frame_idx] = 0.02;
      rd_tr[frame_idx] = rd_tail;
      continue;
    }

    pLung_tr[frame_idx] = 0.95 + 0.05 * Math.sin(2 * Math.PI * 0.9 * frame_sec);

    if (active_event.kind === "Q") {
      vo_tr[frame_idx] = 0.0;
      stop_tr[frame_idx] = 1.0;
      const next_place = active_event.nextPlace;
      if (next_place && consonant_constriction_dictionary[next_place]) {
        constriction_amounts[next_place][frame_idx] = 1.0;
        constriction_min_areas[next_place][frame_idx] = 0.010;
        fricJ_tr[frame_idx] = consonant_constriction_dictionary[next_place].injection_section;
        if (next_place !== "lab") lipPart_tr[frame_idx] = 1.0;
      } else {
        fricJ_tr[frame_idx] = 2;
      }
      continue;
    }

    if (active_event.kind === "N") {
      vo_tr[frame_idx] = 0.84;
      voicedBool[frame_idx] = true;
      vel_tr[frame_idx] = 1.85;
      const nasal_place = active_event.nPlace || "uvl";
      constriction_amounts[nasal_place][frame_idx] = 1.0;
      constriction_min_areas[nasal_place][frame_idx] = 0.010;
      if (nasal_place === "alv") lipPart_tr[frame_idx] = 0.8;
      rd_tr[frame_idx] = rd_base + 0.14;
      pLung_tr[frame_idx] *= 1.14;
      continue;
    }

    const in_consonant_phase = frame_sec < active_event.cEnd;
    const effective_place = effPlace(active_event.c, active_event.v, active_event.pal);
    const manner_kind = consonant_manner_dictionary[active_event.c];
    const is_alveolar_sibilant = alveolar_sibilant_set.has(active_event.c);
    const is_palatal_sibilant = palatal_sibilant_set.has(active_event.c);

    if (in_consonant_phase && effective_place) {
      const consonant_progress = (frame_sec - active_event.a) / Math.max(0.005, active_event.cEnd - active_event.a);
      if (is_palatal_sibilant) sibPalCav_tr[frame_idx] = 1.0;
      if (effective_place !== "lab" && effective_place !== "glot" && effective_place !== "r_en") lipPart_tr[frame_idx] = 1.0;

      if (effective_place === "glot") {
        vo_tr[frame_idx] = consonant_progress > 0.78 ? (consonant_progress - 0.78) / 0.22 : 0.0;
        rd_tr[frame_idx] = 2.35;
        const aspiration_envelope = 0.90 * Math.pow(Math.sin(Math.PI * Math.min(1, consonant_progress)), 1.55);
        fric_tr[frame_idx] = aspiration_envelope;
        glotFric_tr[frame_idx] = aspiration_envelope;
        fricJ_tr[frame_idx] = 2;
      } else if (active_event.c === "h" && effective_place === "pal") {
        vo_tr[frame_idx] = consonant_progress > 0.72 ? Math.pow((consonant_progress - 0.72) / 0.28, 1.35) : 0.0;
        constriction_amounts.pal[frame_idx] = 0.36 * Math.sin(Math.PI * Math.min(1, consonant_progress));
        constriction_min_areas.pal[frame_idx] = 0.50;
        const palatal_h_envelope = 0.56 * Math.pow(Math.sin(Math.PI * Math.min(1, consonant_progress)), 1.85);
        fric_tr[frame_idx] = palatal_h_envelope;
        sibPalFric_tr[frame_idx] = palatal_h_envelope * 0.45;
        glotFric_tr[frame_idx] = palatal_h_envelope * 0.65;
        sibPalCav_tr[frame_idx] = 0.45;
        fricJ_tr[frame_idx] = consonant_constriction_dictionary.pal.injection_section;
      } else if (manner_kind === "stop") {
        const is_voiceless = voiceless_consonant_set.has(active_event.c);
        const is_velar = effective_place === "vel" || effective_place === "velA" || effective_place === "velF";
        const hold_end_ratio = is_voiceless ? (is_velar ? 0.50 : 0.56) : 0.60;
        if (consonant_progress < hold_end_ratio) {
          vo_tr[frame_idx] = is_voiceless ? 0.0 : 0.32;
          if (!is_voiceless) { voicedBool[frame_idx] = true; pLung_tr[frame_idx] *= 0.80; }
          constriction_amounts[effective_place][frame_idx] = 1.0;
          constriction_min_areas[effective_place][frame_idx] = 0.005;
          stop_tr[frame_idx] = 1.0;
          fricJ_tr[frame_idx] = consonant_constriction_dictionary[effective_place].injection_section;
        } else {
          const release_progress = (consonant_progress - hold_end_ratio) / (1.0 - hold_end_ratio);
          const voiceless_vot_start = is_velar ? 0.70 : 0.65;
          const voiced_wait = is_velar ? 0.15 : 0.15;
          vo_tr[frame_idx] = is_voiceless
            ? (release_progress > voiceless_vot_start ? (release_progress - voiceless_vot_start) / (1.0 - voiceless_vot_start) : 0.0)
            : (release_progress < voiced_wait ? 0.34 : (0.34 + 0.66 * Math.min(1.0, (release_progress - voiced_wait) / (1.0 - voiced_wait))));
          if (!is_voiceless || release_progress > voiceless_vot_start) voicedBool[frame_idx] = true;
          constriction_amounts[effective_place][frame_idx] = Math.max(0.0, 1.0 - 1.85 * release_progress);
          constriction_min_areas[effective_place][frame_idx] = 0.18 + 0.68 * release_progress;
          const burst_envelope = Math.sin(Math.PI * Math.min(1.0, release_progress * 1.18));
          if (effective_place === "lab") {
            lipPart_tr[frame_idx] = Math.min(0.70, release_progress * 1.18);
            // Natural bilabial release pop (tames /p/ boom while leaving /b/ untouched) + voiceless VOT aspiration
            labPop_tr[frame_idx] = 0.44 * burst_envelope;
            if (is_voiceless && release_progress < voiceless_vot_start) glotFric_tr[frame_idx] = 0.38 * burst_envelope;
          } else {
            // Cavity-gain-compensated bursts: velar injects behind a +12 dB front cavity, alveolar at 0 dB near teeth
            const burst_amplitude = is_voiceless ? (effective_place === "alv" ? 0.96 : 0.70) : (effective_place === "alv" ? 0.86 : 0.56);
            burst_tr[frame_idx] = burst_amplitude * burst_envelope;
          }
          fricJ_tr[frame_idx] = consonant_constriction_dictionary[effective_place].injection_section;
        }
      } else if (manner_kind === "affr") {
        vo_tr[frame_idx] = 0.0;
        if (consonant_progress < 0.14) {
          constriction_amounts[effective_place][frame_idx] = 1.0;
          constriction_min_areas[effective_place][frame_idx] = 0.010;
          stop_tr[frame_idx] = 0.85;
          // Gentle pre-release breathy toe so C1 affricate crosses 0.012 smoothly (<= 1.6 dB/5ms!)
          const breathy_toe = 0.26 * Math.pow(consonant_progress / 0.14, 1.4);
          fric_tr[frame_idx] = breathy_toe;
          if (is_alveolar_sibilant) sibAlvFric_tr[frame_idx] = breathy_toe;
          else sibPalFric_tr[frame_idx] = breathy_toe;
        } else {
          const frication_progress = (consonant_progress - 0.14) / 0.86;
          constriction_amounts[effective_place][frame_idx] = 0.94 - 0.16 * frication_progress;
          constriction_min_areas[effective_place][frame_idx] = 0.08 + 0.05 * frication_progress;
          const affricate_frication = 0.26 * Math.max(0, 1.0 - frication_progress * 2.5) + 0.96 * Math.pow(Math.sin(Math.PI * Math.min(1, frication_progress)), 1.75);
          fric_tr[frame_idx] = affricate_frication;
          if (is_alveolar_sibilant) sibAlvFric_tr[frame_idx] = affricate_frication;
          else sibPalFric_tr[frame_idx] = affricate_frication;
        }
        fricJ_tr[frame_idx] = consonant_constriction_dictionary[effective_place].injection_section;
      } else if (manner_kind === "fric") {
        const is_voiceless = voiceless_consonant_set.has(active_event.c);
        const prev_event = active_event_idx > 0 ? events[active_event_idx - 1] : undefined;
        const is_affricated_onset = !is_voiceless && (active_event.c === "z" || active_event.c === "j") && (!prev_event || prev_event.kind === "pau" || prev_event.kind === "N");
        const affricate_cut_ratio = (active_event.c === "j") ? 0.22 : 0.14;
        if (is_affricated_onset && consonant_progress < affricate_cut_ratio) {
          vo_tr[frame_idx] = 0.34;
          pLung_tr[frame_idx] *= 0.80;
          voicedBool[frame_idx] = true;
          constriction_amounts[effective_place][frame_idx] = 1.0;
          constriction_min_areas[effective_place][frame_idx] = 0.008;
          stop_tr[frame_idx] = 0.90;
          fricJ_tr[frame_idx] = consonant_constriction_dictionary[effective_place].injection_section;
        } else {
          const fricative_progress = is_affricated_onset ? (consonant_progress - affricate_cut_ratio) / (1.0 - affricate_cut_ratio) : consonant_progress;
          vo_tr[frame_idx] = is_voiceless ? 0.0 : (active_event.c === "v" || active_event.c === "dh" ? 0.45 : 0.33);
          if (!is_voiceless) voicedBool[frame_idx] = true;
          const fricative_envelope = is_voiceless
            ? Math.pow(Math.sin(Math.PI * Math.min(1, fricative_progress)), 1.75)
            : Math.pow(Math.sin(Math.PI * Math.min(1, fricative_progress)), 1.45);
          const is_soft_broadband_fric = active_event.c === "f" || active_event.c === "v" || active_event.c === "th" || active_event.c === "dh";
          constriction_amounts[effective_place][frame_idx] = 0.96;
          constriction_min_areas[effective_place][frame_idx] = is_soft_broadband_fric ? 0.16 : 0.08;
          const fricative_base_gain = active_event.c === "f" ? 0.70
            : active_event.c === "v" ? 0.46
            : active_event.c === "th" ? 0.56
            : active_event.c === "dh" ? 0.44
            : (is_voiceless ? 1.00 : 1.24);
          const fricative_level = fricative_base_gain * fricative_envelope;
          fric_tr[frame_idx] = fricative_level;
          if (active_event.c === "f" || active_event.c === "v") {
            lipPart_tr[frame_idx] = 0.45;
            if (active_event.c === "f") labPop_tr[frame_idx] = 0.18 * fricative_envelope;
            broadFric_tr[frame_idx] = fricative_level;
          } else if (is_alveolar_sibilant) {
            sibAlvFric_tr[frame_idx] = fricative_level;
          } else if (is_palatal_sibilant) {
            sibPalFric_tr[frame_idx] = fricative_level;
          } else {
            broadFric_tr[frame_idx] = fricative_level;
          }
          fricJ_tr[frame_idx] = consonant_constriction_dictionary[effective_place].injection_section;
        }
      } else if (manner_kind === "nas") {
        const soft_onset = active_event.isPhraseStart ? (0.35 + 0.65 * Math.min(1, (frame_sec - active_event.a) / 0.024)) : 1.0;
        vo_tr[frame_idx] = 0.84 * soft_onset;
        voicedBool[frame_idx] = true;
        vel_tr[frame_idx] = 1.85;
        constriction_amounts[effective_place][frame_idx] = 1.0;
        constriction_min_areas[effective_place][frame_idx] = 0.010;
        rd_tr[frame_idx] = rd_base + 0.14;
        pLung_tr[frame_idx] *= 1.14 * soft_onset;
      } else if (manner_kind === "tap") {
        const flap_curve = Math.sin(Math.PI * consonant_progress);
        const soft_onset = active_event.isPhraseStart ? (0.35 + 0.65 * Math.min(1, (frame_sec - active_event.a) / 0.022)) : 1.0;
        vo_tr[frame_idx] = (0.92 - 0.44 * flap_curve) * soft_onset;
        pLung_tr[frame_idx] *= (1.00 - 0.38 * flap_curve) * soft_onset;
        voicedBool[frame_idx] = true;
        constriction_amounts[effective_place][frame_idx] = Math.min(1.0, flap_curve * 1.04);
        constriction_min_areas[effective_place][frame_idx] = 0.060;
      } else if (manner_kind === "glide") {
        const soft_onset = active_event.isPhraseStart ? (0.28 + 0.72 * Math.min(1, (frame_sec - active_event.a) / 0.028)) : 1.0;
        vo_tr[frame_idx] = 0.92 * soft_onset;
        pLung_tr[frame_idx] *= 0.94 * soft_onset;
        voicedBool[frame_idx] = true;
      }
    } else {
      const vowel_progress = (frame_sec - active_event.cEnd) / Math.max(0.01, active_event.e - active_event.cEnd);
      if (active_event.devoiced) {
        vo_tr[frame_idx] = 0.0;
        if (is_palatal_sibilant) sibPalCav_tr[frame_idx] = 0.90;
        if (effective_place !== "lab" && effective_place !== "glot") lipPart_tr[frame_idx] = 0.85;
        const devoiced_frication = ((is_alveolar_sibilant || is_palatal_sibilant) ? 0.74 : 0.55) * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * vowel_progress)), 1.7);
        fric_tr[frame_idx] = devoiced_frication;
        if (is_alveolar_sibilant) sibAlvFric_tr[frame_idx] = devoiced_frication;
        else if (is_palatal_sibilant) sibPalFric_tr[frame_idx] = devoiced_frication;
        else glotFric_tr[frame_idx] = devoiced_frication;
        fricJ_tr[frame_idx] = (effective_place && consonant_constriction_dictionary[effective_place]) ? consonant_constriction_dictionary[effective_place].injection_section : 2;
        rd_tr[frame_idx] = 2.25;
      } else {
        const is_bare_phrase_start = active_event.isPhraseStart && !active_event.c;
        const soft_onset = is_bare_phrase_start ? (0.30 + 0.70 * Math.min(1.0, (frame_sec - active_event.a) / 0.022)) : 1.0;
        vo_tr[frame_idx] = is_bare_phrase_start ? Math.min(1.0, 0.35 + 0.65 * ((frame_sec - active_event.a) / 0.020)) : 1.0;
        voicedBool[frame_idx] = true;
        const is_long_phrase_end = active_event.isUttEnd || (active_event.isPhraseEnd && active_event.pLen >= 2);
        let tail_sigh_amount = 0.0;
        if (is_long_phrase_end && vowel_progress > 0.52) {
          tail_sigh_amount = Math.pow((vowel_progress - 0.52) / 0.48, 1.35) * (active_event.isUttEnd ? 1.0 : 0.45);
        }
        // Organic phrase-final cute scoop (smooth power 1.65 avoids sharp whip-induced early EOS on commas)
        if (is_long_phrase_end && (active_event.e - frame_sec) < 0.105) {
          const scoop_progress = 1.0 - Math.max(0, active_event.e - frame_sec) / 0.105;
          scoop_tr[frame_idx] = Math.pow(scoop_progress, 1.65) * (active_event.isUttEnd ? 1.0 : 0.76);
        }
        const boundary_softness = Math.max(0, 1.0 - vowel_progress * 4.5) * 0.16 + (vowel_progress > 0.82 ? (vowel_progress - 0.82) / 0.18 * 0.18 : 0);
        sigh_tr[frame_idx] = tail_sigh_amount;
        rd_tr[frame_idx] = rd_base + (rd_tail - rd_base) * tail_sigh_amount + 0.18 * boundary_softness;

        const after_voiceless = voiceless_consonant_set.has(active_event.c);
        const after_soft_consonant = active_event.c === "h" || active_event.c === "f";
        const after_glide = active_event.c === "w" || active_event.c === "y";
        const onset_ramp = after_soft_consonant
          ? Math.min(1.0, 0.45 + 1.45 * vowel_progress)
          : (after_voiceless
              ? Math.min(1.0, 0.66 + 1.40 * vowel_progress)
              : (after_glide && active_event.isPhraseStart ? Math.min(0.92, 0.72 + 0.35 * vowel_progress) : Math.min(1.0, 0.90 + 0.30 * vowel_progress)));
        const nucleus_contour = Math.sin(Math.PI * Math.pow(Math.max(0, Math.min(1, vowel_progress)), 0.80));
        pLung_tr[frame_idx] *= soft_onset * onset_ramp * (0.87 + 0.19 * nucleus_contour) * (vowel_lung_pressure_dictionary[active_event.v] || 1.06);

        if (active_event.v === "a") {
          chink_tr[frame_idx] = 0.24;
          rd_tr[frame_idx] -= 0.10;
        } else {
          chink_tr[frame_idx] = 0.36;
        }
        if (is_long_phrase_end && vowel_progress > 0.58) {
          pLung_tr[frame_idx] *= 1.0 - (active_event.isUttEnd ? 0.42 : 0.20) * ((vowel_progress - 0.58) / 0.42);
        }
      }
    }
  }

  const smoothed_lip_part = smooth1(Array.from(lipPart_tr), 14);
  const smoothed_palatal_cavity = smooth1(Array.from(sibPalCav_tr), 14);
  for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
    const lip_part_amount = smoothed_lip_part[frame_idx];
    if (lip_part_amount > 0.01) {
      for (let section_index = 27; section_index < oral_tract_section_count; section_index++) {
        const parted_target = Math.max(A_tr[frame_idx][section_index], 2.15);
        A_tr[frame_idx][section_index] = A_tr[frame_idx][section_index] * (1.0 - lip_part_amount) + parted_target * lip_part_amount;
      }
    }
    const sublingual_cavity_amount = smoothed_palatal_cavity[frame_idx];
    if (sublingual_cavity_amount > 0.01) {
      // Young-female anatomical sublingual cavity (1.85 cm²): uniform 4.2-4.6 kHz across shi/sha/shu/sho/chi/ji!
      for (let section_index = 25; section_index <= 27; section_index++) {
        A_tr[frame_idx][section_index] = A_tr[frame_idx][section_index] * (1.0 - sublingual_cavity_amount) + 1.85 * sublingual_cavity_amount;
      }
      for (let section_index = 28; section_index < oral_tract_section_count; section_index++) {
        A_tr[frame_idx][section_index] = A_tr[frame_idx][section_index] * (1.0 - sublingual_cavity_amount) + 2.15 * sublingual_cavity_amount;
      }
    }
  }

  for (const place_key of constriction_place_keys) {
    const smoothed_amount = smooth1(constriction_amounts[place_key], 10);
    const constriction_spec = consonant_constriction_dictionary[place_key];
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      const amount = smoothed_amount[frame_idx];
      if (amount <= 0.005) continue;
      const target_min_area = constriction_min_areas[place_key][frame_idx];
      for (let section_index = 5; section_index < oral_tract_section_count; section_index++) {
        const gaussian_weight = Math.exp(-0.5 * Math.pow((section_index - constriction_spec.center_section) / constriction_spec.gaussian_width, 2));
        const constriction_weight = Math.min(1.0, amount * gaussian_weight);
        if (constriction_weight > 0.001) {
          A_tr[frame_idx][section_index] = A_tr[frame_idx][section_index] * (1.0 - constriction_weight) + target_min_area * constriction_weight;
        }
      }
    }
  }

  const velSm = smooth1(Array.from(vel_tr), 16);
  const voSm = smooth1(Array.from(vo_tr), 12);
  const rdSm = smooth1(Array.from(rd_tr), 26);
  const chinkSm = smooth1(Array.from(chink_tr), 26);
  const pLungSm = smooth1(Array.from(pLung_tr), 16);

  // WHAT: Nearest-neighbor fill for turbulence injection section indices across silent/vowel frames.
  // WHY: Ensures smooth 46ms sibilant onset/offset ramps inject turbulence at the exact constriction section without jumping to section -1.
  {
    const filled_injection_indices = new Int32Array(fricJ_tr);
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      if (filled_injection_indices[frame_idx] >= 0) continue;
      let nearest_section = 27;
      let nearest_distance = 9999;
      for (let offset = 1; offset <= 12; offset++) {
        if (frame_idx + offset < frame_count && fricJ_tr[frame_idx + offset] >= 0) {
          nearest_section = fricJ_tr[frame_idx + offset];
          nearest_distance = offset;
          break;
        }
        if (frame_idx - offset >= 0 && fricJ_tr[frame_idx - offset] >= 0) {
          nearest_section = fricJ_tr[frame_idx - offset];
          nearest_distance = offset;
          break;
        }
      }
      filled_injection_indices[frame_idx] = nearest_distance < 9999 ? nearest_section : 27;
    }
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) fricJ_tr[frame_idx] = filled_injection_indices[frame_idx];
  }

  const fricSm = smooth1(Array.from(fric_tr), 46);
  const sibAlvFricSm = smooth1(smooth1(Array.from(sibAlvFric_tr), 32), 32);
  const sibPalFricSm = smooth1(smooth1(Array.from(sibPalFric_tr), 36), 36);
  const broadFricSm = smooth1(Array.from(broadFric_tr), 36);
  const glotFricSm = smooth1(Array.from(glotFric_tr), 38);
  const burstSm = smooth1(Array.from(burst_tr), 14);
  const labPopSm = smooth1(Array.from(labPop_tr), 14);
  const stopSm = smooth1(Array.from(stop_tr), 10);
  const sighSm = smooth1(Array.from(sigh_tr), 30);
  const scoopSm = smooth1(Array.from(scoop_tr), 16);

  const moras_for_f0_rule = events.map((event_item) => ({
    t: event_item.raw,
    kind: event_item.kind,
    c: event_item.c || "",
    v: event_item.v,
    a: event_item.a,
    b: event_item.cEnd,
    e: event_item.e,
  }));

  let f0_fr;
  if (flatHz) {
    f0_fr = new Array(frame_count).fill(flatHz);
  } else if (uta_hz && uta_hz.length) {
    const raw_uta_f0 = new Array(frame_count).fill(uta_hz[0]);
    const non_pause_events = events.filter((event_item) => event_item.kind !== "pau");
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      const frame_sec = (frame_idx + 0.5) * frame_period_sec;
      let target_hz = uta_hz[0];
      for (let event_idx = 0; event_idx < non_pause_events.length; event_idx++) {
        if (frame_sec >= non_pause_events[event_idx].a && frame_sec <= non_pause_events[event_idx].e) {
          target_hz = uta_hz[Math.min(event_idx, uta_hz.length - 1)];
          break;
        }
        if (frame_sec > non_pause_events[event_idx].e) {
          target_hz = uta_hz[Math.min(event_idx, uta_hz.length - 1)];
        }
      }
      raw_uta_f0[frame_idx] = target_hz;
    }
    f0_fr = smooth1(raw_uta_f0, 45);
  } else if (lang === "en-nz") {
    f0_fr = buildNzeF0Contour(events, frame_count, hz, /[?？]$/.test(String(input_text || "").trim()));
  } else {
    const [, phrases] = annotate(input_text);
    const accent_options = { phrases, question: /[?？]$/.test(String(input_text || "").trim()) };
    f0_fr = f0Rule(moras_for_f0_rule, frame_count, { ...ACCENT_KAWAII, reg: hz, ...accent_options });
  }

  // WHAT: Modulate the macro F0 contour with consonantal micro-perturbations, subtle vibrato, and phrase-final cute scoop.
  // WHY: Adds natural aerodynamic F0 dip/rise on voiced vs. voiceless onsets and lifelike 5.6 Hz physiological tremor.
  {
    const f0_micro_rng = makeRng(seed + 7919);
    const micro_semitones = new Array(frame_count).fill(0.0);
    let onset_perturbation_st = 0.0;
    let ar_state1 = 0.0;
    let ar_state2 = 0.0;
    const perturbation_decay = Math.exp(-frame_period_sec / 0.030);
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      const is_voiced_now = voicedBool[frame_idx] ? 1 : 0;
      const was_voiced_prev = frame_idx > 0 && voicedBool[frame_idx - 1] ? 1 : 0;
      const frame_sec = (frame_idx + 0.5) * frame_period_sec;
      const active_event_idx = frame_event_indices[frame_idx];
      const active_event = active_event_idx >= 0 ? events[active_event_idx] : null;
      if (is_voiced_now && !was_voiced_prev) {
        if (active_event && active_event.isPhraseStart) onset_perturbation_st = flatHz ? -2.00 : -0.50;
        else onset_perturbation_st = (active_event && voiced_obstruent_set.has(active_event.c)) ? -1.15 : (flatHz ? 1.80 : 1.25);
      } else {
        onset_perturbation_st *= perturbation_decay;
      }
      const gaussian_noise = (f0_micro_rng.random() + f0_micro_rng.random() + f0_micro_rng.random() - 1.5) * 0.82;
      const next_ar_state = 0.80 * ar_state1 - 0.28 * ar_state2 + 0.31 * gaussian_noise;
      ar_state2 = ar_state1;
      ar_state1 = next_ar_state;
      const micro_vibrato_st = 0.40 * Math.sin(2 * Math.PI * 5.6 * frame_sec + 0.4) + ar_state1;
      const scoop_lift_st = (lang === "en-nz" ? 0.0 : scoop) * scoopSm[frame_idx];
      micro_semitones[frame_idx] = onset_perturbation_st + micro_vibrato_st + scoop_lift_st;
    }
    const smoothed_micro_semitones = smooth1(micro_semitones, 6);
    for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
      f0_fr[frame_idx] *= Math.pow(2.0, smoothed_micro_semitones[frame_idx] / 12.0);
    }
  }

  return { n: frame_count, fpz: frame_period_sec, A_tr, velSm, voSm, rdSm, chinkSm, pLungSm, fricSm, sibAlvFricSm, sibPalFricSm, broadFricSm, glotFricSm, burstSm, labPopSm, fricJ_tr, stopSm, sighSm, f0_fr, voicedBool, events };
}
