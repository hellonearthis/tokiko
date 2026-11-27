/**
 * vocal_tract_geometry.mjs — Anatomical 4-Branch Vocal Tract Geometry, Consonant Tables, PRNG & Trajectory Smoothers
 *
 * Pure functional core module providing shared physical tract constants, 31-section vowel/consonant area equations
 * (Japanese 5-vowel pentagon + 12 New Zealand English monophthongs), deterministic Mulberry32 PRNG, and trajectory smoothers.
 */

export const SR = 44100;
export const frame_period_ms = 5.0;

// WHAT: Define anatomical section counts and side-branch junction indices for the 4-branch vocal tract.
// WHY: Encodes the 12.4 cm young-female main tract (M=31), nasal tract (MN=23), paranasal sinus (MS=10), and piriform fossa (MP=3).
export const oral_tract_section_count = 31;
export const nasal_tract_section_count = 23;
export const sinus_branch_section_count = 10;
export const piriform_fossa_section_count = 3;
export const velum_junction_section_index = 14;
export const sinus_junction_section_index = 15;
export const piriform_junction_section_index = 4;

// WHAT: Immutable consonant articulatory place, manner, voicing, and sibilant classification tables.
// WHY: Shared across Japanese mora planning, New Zealand English syllable planning, and 5ms vocal-tract trajectory synthesis.
export const consonant_place_dictionary = Object.freeze({
  p: "lab", b: "lab", m: "lab", f: "lab", v: "lab", w: "lab",
  th: "dent", dh: "dent",
  t: "alv", d: "alv", n: "alv", s: "alv", z: "alv", ts: "alv", r: "alv", l: "l_clear",
  sh: "pal", zh: "pal", ch: "pal", j: "pal", y: "pal", r_en: "r_en",
  k: "vel", g: "vel", ng: "vel", h: "glot", "": null,
});

export const consonant_manner_dictionary = Object.freeze({
  p: "stop", b: "stop", t: "stop", d: "stop", k: "stop", g: "stop",
  m: "nas", n: "nas", ng: "nas",
  s: "fric", z: "fric", sh: "fric", zh: "fric", j: "fric", f: "fric", v: "fric", th: "fric", dh: "fric",
  ch: "affr", ts: "affr", h: "h", r: "tap", y: "glide", w: "glide", l: "glide", r_en: "glide", "": null,
});

export const voiceless_consonant_set = new Set(["k", "s", "sh", "t", "ch", "ts", "h", "f", "p", "th"]);
export const voiced_obstruent_set = new Set(["g", "d", "b", "z", "j", "v", "dh", "zh"]);
export const alveolar_sibilant_set = new Set(["s", "z", "ts"]);
export const palatal_sibilant_set = new Set(["sh", "j", "ch", "zh"]);

// WHAT: Gaussian constriction center, width, and turbulence injection section per articulatory place.
// WHY: Pins acoustic dipole placement and oral closure shapes to exact anatomical section indices along the 31-section tract.
export const consonant_constriction_dictionary = Object.freeze({
  lab:  Object.freeze({ center_section: 28.9, gaussian_width: 0.95, injection_section: 29 }),
  dent: Object.freeze({ center_section: 28.0, gaussian_width: 1.00, injection_section: 28 }),
  alv:  Object.freeze({ center_section: 26.5, gaussian_width: 1.10, injection_section: 27 }),
  pal:  Object.freeze({ center_section: 23.0, gaussian_width: 1.35, injection_section: 24 }),
  velF: Object.freeze({ center_section: 19.8, gaussian_width: 1.55, injection_section: 20 }),
  velA: Object.freeze({ center_section: 17.8, gaussian_width: 1.55, injection_section: 18 }),
  vel:  Object.freeze({ center_section: 16.4, gaussian_width: 1.65, injection_section: 17 }),
  uvl:  Object.freeze({ center_section: 14.5, gaussian_width: 1.75, injection_section: 15 }),
});

// WHAT: Construct a deterministic Mulberry32 pseudo-random number generator from an integer seed.
// WHY: Bit-exact reproducibility across Node.js and browsers requires deterministic glottal jitter, shimmer, and turbulence noise.
//      The closed-over `rng_state_uint32` preserves the exported `{ random, uniform }` API contract across callers.
export function makeRng(seed) {
  let rng_state_uint32 = (Math.trunc(seed) ^ 0x6d2b79f5) >>> 0;
  const random = () => {
    rng_state_uint32 = (rng_state_uint32 + 0x6d2b79f5) | 0;
    let mixed_hash_uint32 = Math.imul(rng_state_uint32 ^ (rng_state_uint32 >>> 15), 1 | rng_state_uint32);
    mixed_hash_uint32 = (mixed_hash_uint32 + Math.imul(mixed_hash_uint32 ^ (mixed_hash_uint32 >>> 7), 61 | mixed_hash_uint32)) ^ mixed_hash_uint32;
    return ((mixed_hash_uint32 ^ (mixed_hash_uint32 >>> 14)) >>> 0) / 4294967296.0;
  };
  return {
    random,
    uniform: (lower_bound, upper_bound) => lower_bound + (upper_bound - lower_bound) * random(),
  };
}

// WHAT: Apply a 1-pass centered moving-average smoothing filter over a 5ms-frame parameter trajectory.
// WHY: Coarticulatory transitions (area functions, velum, voicing) require smooth finite-duration ramps to avoid acoustic clicks.
export function smooth1(input_series, smoothing_window_ms) {
  const kernel_width = Math.max(1, Math.trunc(smoothing_window_ms / frame_period_ms));
  const series_length = input_series.length;
  if (kernel_width <= 1 || series_length === 0) return Array.from(input_series);

  // WHAT: Build an edge-replicated scratchpad Float64Array locally inside this pure function.
  // WHY: Hot-path typed buffer avoids boundary zero-padding artifacts while keeping input_series immutable.
  const padded_length = series_length + 2 * kernel_width;
  const padded_series = new Float64Array(padded_length);
  for (let pad_index = 0; pad_index < kernel_width; pad_index++) {
    padded_series[pad_index] = input_series[0];
    padded_series[kernel_width + series_length + pad_index] = input_series[series_length - 1];
  }
  for (let sample_index = 0; sample_index < series_length; sample_index++) {
    padded_series[kernel_width + sample_index] = input_series[sample_index];
  }
  const center_offset = Math.floor((kernel_width - 1) / 2);
  const smoothed_series = new Array(series_length);
  const inverse_kernel_width = 1.0 / kernel_width;
  for (let sample_index = 0; sample_index < series_length; sample_index++) {
    const window_end_index = sample_index + kernel_width + center_offset;
    let window_sum = 0.0;
    for (let tap_index = 0; tap_index < kernel_width; tap_index++) {
      const source_index = window_end_index - tap_index;
      if (source_index >= 0 && source_index < padded_length) window_sum += padded_series[source_index] * inverse_kernel_width;
    }
    smoothed_series[sample_index] = window_sum;
  }
  return smoothed_series;
}

// WHAT: Apply a two-pass boxcar (triangular kernel) smoother to a scalar trajectory.
// WHY: Produces C1-continuous F0 pitch contours free of sharp slope corners at mora/syllable boundaries.
export function smoothTri(input_series, kernel_width) {
  if (kernel_width <= 1 || !input_series.length) return input_series.slice();
  let current_series = input_series.slice();
  for (let pass_index = 0; pass_index < 2; pass_index++) {
    const left_half_width = pass_index === 0 ? Math.floor(kernel_width / 2) : (kernel_width - 1 - Math.floor(kernel_width / 2));
    const right_half_width = kernel_width - 1 - left_half_width;
    const series_length = current_series.length;
    const padded_series = new Float64Array(left_half_width + series_length + right_half_width);
    const prefix_sum_array = new Float64Array(padded_series.length + 1);
    for (let pad_index = 0; pad_index < left_half_width; pad_index++) padded_series[pad_index] = current_series[0];
    for (let sample_index = 0; sample_index < series_length; sample_index++) padded_series[left_half_width + sample_index] = current_series[sample_index];
    for (let pad_index = 0; pad_index < right_half_width; pad_index++) padded_series[left_half_width + series_length + pad_index] = current_series[series_length - 1];
    for (let prefix_index = 0; prefix_index < padded_series.length; prefix_index++) prefix_sum_array[prefix_index + 1] = prefix_sum_array[prefix_index] + padded_series[prefix_index];
    const next_series = new Array(series_length);
    for (let sample_index = 0; sample_index < series_length; sample_index++) {
      next_series[sample_index] = (prefix_sum_array[sample_index + kernel_width] - prefix_sum_array[sample_index]) / kernel_width;
    }
    current_series = next_series;
  }
  return current_series;
}

// WHAT: Resolve coarticulated place of articulation based on following vowel context and palatalization.
// WHY: Velars shift forward before front vowels ('ki'/'ke'/'kya') and 'hi' palatalizes into a palatal fricative.
export function effPlace(consonant_symbol, vowel_symbol, is_palatalized) {
  const base_place = consonant_place_dictionary[consonant_symbol];
  const is_front_vowel = vowel_symbol === "i" || vowel_symbol === "e"
    || vowel_symbol === "IY" || vowel_symbol === "IH" || vowel_symbol === "EH" || vowel_symbol === "AE";
  const is_open_vowel = vowel_symbol === "a" || vowel_symbol === "AA" || vowel_symbol === "AH";
  if (base_place === "vel" && (is_front_vowel || is_palatalized)) return "velF";
  if (base_place === "vel" && is_open_vowel) return "velA";
  if (consonant_symbol === "h" && (vowel_symbol === "i" || vowel_symbol === "IY" || is_palatalized)) return "pal";
  return base_place;
}

// WHAT: Compute the 31-section cross-sectional area vector (cm²) for a Japanese or New Zealand English vowel and smile factor.
// WHY: Encodes the anatomical young-female vocal-tract area profiles (epilarynx collar j=0..3, piriform junction j=4, and oral cavities j=5..30).
export function buildVowelArea(vowel_symbol, smile = 0.52) {
  const area_sections_array = new Float64Array(oral_tract_section_count);
  const gaussianBell = (section_index, center_section, width_sections) => (
    Math.exp(-0.5 * Math.pow((section_index - center_section) / width_sections, 2))
  );
  const clamped_smile = Math.max(0, Math.min(1.5, smile));
  const nze_epilarynx_scale_dictionary = Object.freeze({
    IY: 0.95, EH: 0.93, AE: 0.90, IH: 0.98, AX: 0.96, ER: 0.98,
    AH: 0.90, AA: 0.88, OH: 0.94, AO: 1.04, UH: 1.02, UW: 1.02,
  });
  const epilarynx_scale = vowel_symbol === "a" ? 0.88
    : vowel_symbol === "e" ? 0.92
    : vowel_symbol === "i" ? 0.95
    : vowel_symbol === "u" ? 1.04
    : vowel_symbol === "o" ? 1.04
    : (nze_epilarynx_scale_dictionary[vowel_symbol] || 1.0);

  for (let section_index = 0; section_index < oral_tract_section_count; section_index++) {
    let section_area_cm2 = 2.40;
    if (section_index <= 3) {
      section_area_cm2 = (0.33 + 0.054 * section_index) * epilarynx_scale;
    } else if (section_index === 4) {
      section_area_cm2 = 1.82 * (0.62 + 0.38 * epilarynx_scale);
    } else if (vowel_symbol === "a") {
      section_area_cm2 = 2.50 - 2.12 * gaussianBell(section_index, 9.6, 3.6) + 3.05 * gaussianBell(section_index, 21.5, 4.5) + (0.72 + 0.25 * clamped_smile) * gaussianBell(section_index, 30.0, 2.2);
    } else if (vowel_symbol === "i") {
      section_area_cm2 = 2.60 + 3.15 * gaussianBell(section_index, 10.5, 4.2) - 2.38 * gaussianBell(section_index, 23.0, 3.6) + (1.45 + 0.24 * clamped_smile) * gaussianBell(section_index, 30.2, 1.8);
    } else if (vowel_symbol === "u") {
      section_area_cm2 = 2.40 + 2.80 * gaussianBell(section_index, 8.6, 3.5) - 2.24 * gaussianBell(section_index, 16.2, 3.1) + 1.75 * gaussianBell(section_index, 24.0, 2.8) - (2.10 - 0.18 * clamped_smile) * gaussianBell(section_index, 29.8, 2.5);
    } else if (vowel_symbol === "e") {
      section_area_cm2 = 2.30 + 1.80 * gaussianBell(section_index, 11.0, 4.0) - 1.48 * gaussianBell(section_index, 19.2, 3.2) + (0.62 + 0.24 * clamped_smile) * gaussianBell(section_index, 29.8, 2.2);
    } else if (vowel_symbol === "o") {
      section_area_cm2 = 2.50 - 2.08 * gaussianBell(section_index, 12.0, 3.3) + 3.45 * gaussianBell(section_index, 22.5, 3.4) - (1.98 - 0.15 * clamped_smile) * gaussianBell(section_index, 29.6, 2.3);
    } else if (vowel_symbol === "IY") {
      section_area_cm2 = 2.60 + 3.15 * gaussianBell(section_index, 10.5, 4.2) - 2.38 * gaussianBell(section_index, 23.0, 3.6) + (1.45 + 0.24 * clamped_smile) * gaussianBell(section_index, 30.2, 1.8);
    } else if (vowel_symbol === "EH") {
      section_area_cm2 = 2.45 + 2.55 * gaussianBell(section_index, 10.8, 4.1) - 2.02 * gaussianBell(section_index, 21.8, 3.4) + (0.95 + 0.24 * clamped_smile) * gaussianBell(section_index, 30.0, 2.0);
    } else if (vowel_symbol === "AE") {
      section_area_cm2 = 2.30 + 1.25 * gaussianBell(section_index, 11.2, 3.8) - 1.25 * gaussianBell(section_index, 18.8, 3.3) + 0.55 * gaussianBell(section_index, 24.5, 3.0) + (0.75 + 0.24 * clamped_smile) * gaussianBell(section_index, 30.0, 2.2);
    } else if (vowel_symbol === "IH") {
      section_area_cm2 = 2.32 + 1.55 * gaussianBell(section_index, 8.8, 3.4) - 1.45 * gaussianBell(section_index, 16.0, 3.2) + 0.95 * gaussianBell(section_index, 24.5, 2.8) - 0.85 * gaussianBell(section_index, 29.8, 2.3);
    } else if (vowel_symbol === "AX") {
      section_area_cm2 = 2.30 + 0.75 * gaussianBell(section_index, 9.2, 3.5) - 0.95 * gaussianBell(section_index, 15.8, 3.2) + 0.70 * gaussianBell(section_index, 24.0, 3.0) - 0.75 * gaussianBell(section_index, 29.8, 2.3);
    } else if (vowel_symbol === "ER") {
      section_area_cm2 = 2.35 + 1.85 * gaussianBell(section_index, 9.2, 3.5) - 1.65 * gaussianBell(section_index, 17.6, 3.2) + 0.95 * gaussianBell(section_index, 25.0, 2.6) - (1.75 - 0.15 * clamped_smile) * gaussianBell(section_index, 29.8, 2.4);
    } else if (vowel_symbol === "AH") {
      section_area_cm2 = 2.45 - 1.55 * gaussianBell(section_index, 10.2, 3.6) + 2.15 * gaussianBell(section_index, 21.0, 4.4) + (0.40 + 0.20 * clamped_smile) * gaussianBell(section_index, 30.0, 2.2);
    } else if (vowel_symbol === "AA") {
      section_area_cm2 = 2.50 - 2.05 * gaussianBell(section_index, 9.8, 3.6) + 2.95 * gaussianBell(section_index, 21.5, 4.5) + (0.65 + 0.22 * clamped_smile) * gaussianBell(section_index, 30.0, 2.2);
    } else if (vowel_symbol === "OH") {
      section_area_cm2 = 2.50 - 2.05 * gaussianBell(section_index, 11.4, 3.4) + 3.25 * gaussianBell(section_index, 22.0, 3.6) - (1.45 - 0.15 * clamped_smile) * gaussianBell(section_index, 29.7, 2.3);
    } else if (vowel_symbol === "AO") {
      section_area_cm2 = 2.48 - 1.95 * gaussianBell(section_index, 12.6, 3.3) + 3.40 * gaussianBell(section_index, 22.8, 3.3) - (2.30 - 0.15 * clamped_smile) * gaussianBell(section_index, 29.5, 2.6);
    } else if (vowel_symbol === "UH") {
      section_area_cm2 = 2.38 + 2.35 * gaussianBell(section_index, 8.8, 3.5) - 1.95 * gaussianBell(section_index, 16.2, 3.2) + 1.45 * gaussianBell(section_index, 24.0, 2.8) - (1.85 - 0.15 * clamped_smile) * gaussianBell(section_index, 29.8, 2.4);
    } else if (vowel_symbol === "UW") {
      section_area_cm2 = 2.45 + 2.75 * gaussianBell(section_index, 9.8, 3.8) - 2.15 * gaussianBell(section_index, 20.8, 3.2) + 1.15 * gaussianBell(section_index, 26.2, 2.4) - (1.95 - 0.15 * clamped_smile) * gaussianBell(section_index, 29.8, 2.3);
    } else {
      section_area_cm2 = 2.35;
    }
    area_sections_array[section_index] = Math.max(0.22, section_area_cm2);
  }
  return area_sections_array;
}

// WHAT: Build immutable global vocal-tract posture profiles for each consonant place of articulation.
// WHY: Blending whole-tract consonant postures before applying local constrictions prevents unnatural pharyngeal/oral transitions.
export function buildConsPostures() {
  const gaussianBell = (section_index, center_section, width_sections) => (
    Math.exp(-0.5 * Math.pow((section_index - center_section) / width_sections, 2))
  );
  return Object.freeze(Object.fromEntries(
    ["lab", "dent", "alv", "pal", "vel", "velA", "velF", "r", "l_clear", "r_en"].map((place_key) => {
      const posture_areas = new Float64Array(oral_tract_section_count);
      for (let section_index = 0; section_index < oral_tract_section_count; section_index++) {
        if (section_index <= 3) posture_areas[section_index] = 0.36 + 0.055 * section_index;
        else if (section_index === 4) posture_areas[section_index] = 1.82;
        else if (place_key === "lab") {
          posture_areas[section_index] = Math.max(0.24, 2.50 - 2.08 * gaussianBell(section_index, 12.0, 3.3) + 3.45 * gaussianBell(section_index, 22.5, 3.4) - 2.60 * gaussianBell(section_index, 29.6, 2.3));
        } else if (place_key === "dent") {
          posture_areas[section_index] = Math.max(0.45, 2.35 + 0.30 * gaussianBell(section_index, 12.0, 4.0) - 1.35 * gaussianBell(section_index, 28.0, 1.8) + 0.70 * gaussianBell(section_index, 30.2, 1.6));
        } else if (place_key === "alv") {
          posture_areas[section_index] = Math.max(0.55, 2.35 + 0.35 * gaussianBell(section_index, 12.0, 4.0) - 1.15 * gaussianBell(section_index, 26.5, 2.0) + 0.65 * gaussianBell(section_index, 30.2, 1.8));
        } else if (place_key === "pal") {
          posture_areas[section_index] = Math.max(0.26, 2.55 + 2.95 * gaussianBell(section_index, 10.5, 4.2) - 2.30 * gaussianBell(section_index, 22.8, 3.5) + 1.25 * gaussianBell(section_index, 30.2, 1.8));
        } else if (place_key === "vel") {
          posture_areas[section_index] = Math.max(0.30, 2.40 + 2.05 * gaussianBell(section_index, 8.8, 3.2) - 2.05 * gaussianBell(section_index, 15.8, 2.8) + 1.45 * gaussianBell(section_index, 23.5, 3.0) - 1.32 * gaussianBell(section_index, 29.8, 2.2));
        } else if (place_key === "velA") {
          posture_areas[section_index] = Math.max(0.30, 2.35 + 1.20 * gaussianBell(section_index, 9.5, 3.4) - 1.95 * gaussianBell(section_index, 17.8, 2.6) + 1.65 * gaussianBell(section_index, 24.8, 3.0) + 0.45 * gaussianBell(section_index, 30.0, 2.0));
        } else if (place_key === "velF") {
          posture_areas[section_index] = Math.max(0.32, 2.40 + 1.85 * gaussianBell(section_index, 10.5, 4.0) - 1.75 * gaussianBell(section_index, 20.0, 3.2) + 0.85 * gaussianBell(section_index, 29.8, 2.2));
        } else if (place_key === "r") {
          posture_areas[section_index] = Math.max(0.30, 2.20 + 0.50 * gaussianBell(section_index, 10.0, 3.5) + 2.10 * gaussianBell(section_index, 20.5, 2.8) - 2.05 * gaussianBell(section_index, 26.8, 1.8) + 1.10 * gaussianBell(section_index, 30.2, 1.5));
        } else if (place_key === "l_clear") {
          posture_areas[section_index] = Math.max(0.65, 2.35 + 0.45 * gaussianBell(section_index, 11.5, 4.0) - 1.55 * gaussianBell(section_index, 26.5, 2.0) + 0.85 * gaussianBell(section_index, 30.2, 1.8));
        } else if (place_key === "r_en") {
          posture_areas[section_index] = Math.max(0.42, 2.30 + 0.85 * gaussianBell(section_index, 10.5, 3.8) - 1.75 * gaussianBell(section_index, 23.5, 2.4) + 0.80 * gaussianBell(section_index, 27.0, 2.2) - 1.25 * gaussianBell(section_index, 29.8, 2.2));
        }
      }
      return [place_key, posture_areas];
    })
  ));
}
