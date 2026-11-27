/**
 * japanese_phonology.mjs — Romaji/Kana Normalization, Mora Phonology, Tokyo Pitch Accent & Event Timing
 *
 * Pure functional front-end converting Romaji, Hiragana, and Katakana into timed mora events and F0 pitch contours
 * with Japanese phonological rules (particle 'ha'->'wa', 'ou'/'ei' vowel lengthening, high-vowel devoicing).
 */
import { smoothTri, voiceless_consonant_set, effPlace } from "./vocal_tract_geometry.mjs";

// WHAT: Static lookup tables mapping Romaji trigraphs, digraphs, single vowels, consonant fallbacks, and macron vowels to Katakana.
// WHY: Freezing these immutable dictionaries allows zero-allocation deterministic conversion of Latin/Romaji input into Japanese moras.
const romaji_trigraph_dictionary = Object.freeze({
  sha: "シャ", shi: "シ", shu: "シュ", she: "シェ", sho: "ショ",
  cha: "チャ", chi: "チ", chu: "チュ", che: "チェ", cho: "チョ",
  tsu: "ツ", tsa: "ツァ", tsi: "ツィ", tse: "ツェ", tso: "ツォ",
  kya: "キャ", kyi: "キ", kyu: "キュ", kye: "キェ", kyo: "キョ",
  gya: "ギャ", gyi: "ギ", gyu: "ギュ", gye: "ギェ", gyo: "ギョ",
  sya: "シャ", syi: "シ", syu: "シュ", sye: "シェ", syo: "ショ",
  zya: "ジャ", zyi: "ジ", zyu: "ジュ", zye: "ジェ", zyo: "ジョ",
  jya: "ジャ", jyi: "ジ", jyu: "ジュ", jye: "ジェ", jyo: "ジョ",
  tya: "チャ", tyi: "チ", tyu: "チュ", tye: "チェ", tyo: "チョ",
  cya: "チャ", cyi: "チ", cyu: "チュ", cye: "チェ", cyo: "チョ",
  dya: "ヂャ", dyi: "ヂ", dyu: "ヂュ", dye: "ヂェ", dyo: "ヂョ",
  nya: "ニャ", nyi: "ニ", nyu: "ニュ", nye: "ニェ", nyo: "ニョ",
  hya: "ヒャ", hyi: "ヒ", hyu: "ヒュ", hye: "ヒェ", hyo: "ヒョ",
  bya: "ビャ", byi: "ビ", byu: "ビュ", bye: "ビェ", byo: "ビョ",
  pya: "ピャ", pyi: "ピ", pyu: "ピュ", pye: "ピェ", pyo: "ピョ",
  mya: "ミャ", myi: "ミ", myu: "ミュ", mye: "ミェ", myo: "ミョ",
  rya: "リャ", ryi: "リ", ryu: "リュ", rye: "リェ", ryo: "リョ",
  fya: "フャ", fyu: "フュ", fyo: "フョ", vya: "ヴャ", vyu: "ヴュ", vyo: "ヴョ",
  pha: "ファ", phi: "フィ", phu: "フ", phe: "フェ", pho: "フォ", phy: "フィ",
  thi: "ティ", dhi: "ディ", twu: "トゥ", dwu: "ドゥ", dzu: "ヅ", dzi: "ヂ",
  tha: "サ", thu: "ス", the: "ゼ", tho: "ソ",
  wha: "ワ", whi: "ウィ", whu: "ウ", whe: "ウェ", who: "ウォ",
  kwa: "クァ", gwa: "グァ", xtu: "ッ", xya: "ャ", xyu: "ュ", xyo: "ョ",
});

const romaji_digraph_dictionary = Object.freeze({
  ka: "カ", ki: "キ", ku: "ク", ke: "ケ", ko: "コ",
  sa: "サ", si: "シ", su: "ス", se: "セ", so: "ソ",
  ta: "タ", ti: "チ", tu: "ツ", te: "テ", to: "ト",
  na: "ナ", ni: "ニ", nu: "ヌ", ne: "ネ", no: "ノ",
  ha: "ハ", hi: "ヒ", hu: "フ", he: "ヘ", ho: "ホ",
  ma: "マ", mi: "ミ", mu: "ム", me: "メ", mo: "モ",
  ya: "ヤ", yi: "イ", yu: "ユ", ye: "イェ", yo: "ヨ",
  ra: "ラ", ri: "リ", ru: "ル", re: "レ", ro: "ロ",
  wa: "ワ", wi: "ウィ", wu: "ウ", we: "ウェ", wo: "ヲ",
  ga: "ガ", gi: "ギ", gu: "グ", ge: "ゲ", go: "ゴ",
  za: "ザ", zi: "ジ", zu: "ズ", ze: "ゼ", zo: "ゾ",
  da: "ダ", di: "ヂ", du: "ヅ", de: "デ", do: "ド",
  ba: "バ", bi: "ビ", bu: "ブ", be: "ベ", bo: "ボ",
  pa: "パ", pi: "ピ", pu: "プ", pe: "ペ", po: "ポ",
  ja: "ジャ", ji: "ジ", ju: "ジュ", je: "ジェ", jo: "ジョ",
  fa: "ファ", fi: "フィ", fu: "フ", fe: "フェ", fo: "フォ",
  va: "ヴァ", vi: "ヴィ", vu: "ヴ", ve: "ヴェ", vo: "ヴォ",
  ca: "カ", ci: "シ", cu: "ク", ce: "セ", co: "コ",
  qa: "クァ", qi: "クィ", qu: "ク", qe: "クェ", qo: "クォ",
  xa: "ァ", xi: "ィ", xu: "ゥ", xe: "ェ", xo: "ォ",
});

const romaji_vowel_dictionary = Object.freeze({ a: "ア", i: "イ", u: "ウ", e: "エ", o: "オ" });

const consonant_fallback_dictionary = Object.freeze({
  t: "ト", d: "ド", k: "ク", c: "ク", g: "グ", s: "ス", z: "ズ",
  p: "プ", b: "ブ", v: "ブ", f: "フ", m: "ム", r: "ル", j: "ジ",
  w: "ウ", y: "イ", q: "ク", x: "クス",
});

const macron_vowel_dictionary = Object.freeze({
  ā: "a-", ī: "i-", ū: "u-", ē: "e-", ō: "o-",
  â: "a-", î: "i-", û: "u-", ê: "e-", ô: "o-",
});

// WHAT: Convert Latin/Romaji text (including macrons and geminate consonants) into Katakana while passing native Kana through.
// WHY: Normalization happens upfront so the entire downstream phonological engine operates on a uniform Katakana mora representation.
export function romajiToKata(input_text) {
  const raw_input_text = String(input_text || "");
  // WHAT: Fast-path return when no Latin or macron characters are present.
  // WHY: Pure Japanese Kana input needs no Romaji scanning.
  if (!/[A-Za-z-āīūēōĀĪŪĒŌâîûêôÂÎÛÊÔ]/.test(raw_input_text)) return raw_input_text;

  const expanded_macron_text = /[āīūēōĀĪŪĒŌâîûêôÂÎÛÊÔ]/.test(raw_input_text)
    ? raw_input_text.replace(/[āīūēōĀĪŪĒŌâîûêôÂÎÛÊÔ]/g, (macron_char) => macron_vowel_dictionary[macron_char.toLowerCase()] || macron_char)
    : raw_input_text;

  // WHAT: Map 'l' to 'r' for Japanese flap approximation during Romaji matching.
  // WHY: Japanese phonology lacks a distinct lateral liquid, so 'l' maps to the alveolar tap row.
  const lowercase_romaji_text = expanded_macron_text.toLowerCase().replace(/l/g, "r");
  let katakana_output = "";
  let char_index = 0;
  const text_length = expanded_macron_text.length;

  while (char_index < text_length) {
    const current_char = lowercase_romaji_text[char_index];
    if (current_char < "a" || current_char > "z") {
      // WHAT: Convert hyphens following a mora into the Japanese prolonged sound mark ('ー').
      // WHY: Allows ASCII Romaji inputs like "ma-su" to sustain vowels identically to Katakana long vowels.
      if (current_char === "-" && katakana_output.length && !/[、。，．,.!！?？… 　/|]/.test(katakana_output[katakana_output.length - 1])) {
        katakana_output += "ー";
      } else {
        katakana_output += expanded_macron_text[char_index];
      }
      char_index++;
      continue;
    }
    if (lowercase_romaji_text.startsWith("xtsu", char_index)) {
      katakana_output += "ッ";
      char_index += 4;
      continue;
    }
    // WHAT: Disambiguate syllabic 'n' ('ン') from onset 'n' before vowels or 'y'.
    // WHY: Japanese moraic nasal 'ン' only occurs syllable-finally, before non-vowel/non-y segments, or when explicitly separated by "nn" or "n'".
    if (current_char === "n") {
      const next_char = lowercase_romaji_text[char_index + 1] || "";
      const second_next_char = lowercase_romaji_text[char_index + 2] || "";
      if (next_char === "n") {
        katakana_output += "ン";
        char_index += /[aiueoy]/.test(second_next_char) ? 1 : 2;
        continue;
      }
      if ((next_char === "'" || next_char === "’") && /[aiueoy]/.test(second_next_char)) {
        katakana_output += "ン";
        char_index += 2;
        continue;
      }
      if (!/[aiueoy]/.test(next_char)) {
        katakana_output += "ン";
        char_index++;
        continue;
      }
    }
    // WHAT: Apply bilabial nasal assimilation ('mb'/'mp' -> 'ンb'/'ンp').
    // WHY: Standard Hepburn/Romaji orthography writes moraic nasal before bilabial stops as 'm'.
    if (current_char === "m" && (lowercase_romaji_text[char_index + 1] === "b" || lowercase_romaji_text[char_index + 1] === "p")) {
      katakana_output += "ン";
      char_index++;
      continue;
    }
    if (lowercase_romaji_text.startsWith("tch", char_index) || lowercase_romaji_text.startsWith("ck", char_index)) {
      katakana_output += "ッ";
      char_index++;
      continue;
    }
    // WHAT: Convert doubled consonants into the Japanese geminate sokuon ('ッ').
    // WHY: Doubled stops/fricatives represent a silent oral closure mora, whereas doubled sonorants (r/h/w/y) are collapsed.
    if (current_char === lowercase_romaji_text[char_index + 1] && !/[aiueon]/.test(current_char)) {
      if (current_char === "r" || current_char === "h" || current_char === "w" || current_char === "y") {
        char_index++;
        continue;
      }
      katakana_output += "ッ";
      char_index++;
      continue;
    }
    const trigraph_slice = lowercase_romaji_text.slice(char_index, char_index + 3);
    if (romaji_trigraph_dictionary[trigraph_slice]) {
      katakana_output += romaji_trigraph_dictionary[trigraph_slice];
      char_index += 3;
      continue;
    }
    const digraph_slice = lowercase_romaji_text.slice(char_index, char_index + 2);
    if (romaji_digraph_dictionary[digraph_slice]) {
      katakana_output += romaji_digraph_dictionary[digraph_slice];
      char_index += 2;
      continue;
    }
    if (romaji_vowel_dictionary[current_char]) {
      katakana_output += romaji_vowel_dictionary[current_char];
      char_index++;
      continue;
    }
    if (digraph_slice === "ch") { katakana_output += "チ"; char_index += 2; continue; }
    if (digraph_slice === "sh") { katakana_output += "シュ"; char_index += 2; continue; }
    if (digraph_slice === "ts") { katakana_output += "ツ"; char_index += 2; continue; }
    if (digraph_slice === "th") { katakana_output += "ス"; char_index += 2; continue; }
    if (digraph_slice === "ph") { katakana_output += "フ"; char_index += 2; continue; }
    if (current_char === "h") {
      katakana_output += (katakana_output.length && /[ァ-ヶ]$/.test(katakana_output)) ? "ー" : "フ";
      char_index++;
      continue;
    }
    if (consonant_fallback_dictionary[current_char]) {
      katakana_output += consonant_fallback_dictionary[current_char];
      char_index++;
      continue;
    }
    char_index++;
  }
  return katakana_output;
}

// WHAT: Normalize mixed Romaji and Hiragana input into pure Katakana characters.
// WHY: Unicode Hiragana (U+3041..U+3096) maps 1-to-1 to Katakana via a fixed +0x60 codepoint offset.
export function toKata(input_text) {
  const romaji_normalized_text = romajiToKata(input_text);
  let katakana_text = "";
  for (const character of romaji_normalized_text) {
    const unicode_codepoint = character.codePointAt(0);
    katakana_text += (unicode_codepoint >= 0x3041 && unicode_codepoint <= 0x3096)
      ? String.fromCodePoint(unicode_codepoint + 0x60)
      : character;
  }
  return katakana_text;
}

// WHAT: Build an immutable Katakana-to-[consonant, vowel] phoneme lookup table from the 50-on grid plus palatalized/loan exceptions.
// WHY: Using pure functional transformation with Object.freeze avoids module-level mutation while keeping mora decoding O(1).
const katakana_to_phoneme_dictionary = Object.freeze({
  ...Object.fromEntries(
    [
      ["アイウエオ", ""], ["カキクケコ", "k"], ["サシスセソ", "s"], ["タチツテト", "t"], ["ナニヌネノ", "n"], ["ハヒフヘホ", "h"],
      ["マミムメモ", "m"], ["ヤ・ユ・ヨ", "y"], ["ラリルレロ", "r"], ["ワ・・・ヲ", "w"], ["ガギグゲゴ", "g"], ["ザジズゼゾ", "z"],
      ["ダヂヅデド", "d"], ["バビブベボ", "b"], ["パピプペポ", "p"],
    ].flatMap(([katakana_row_string, consonant_symbol]) => {
      const row_characters_array = Array.from(katakana_row_string);
      const vowel_symbols_array = ["a", "i", "u", "e", "o"];
      return row_characters_array
        .map((katakana_character, vowel_index) => [katakana_character, [consonant_symbol, vowel_symbols_array[vowel_index]]])
        .filter(([katakana_character]) => katakana_character !== "・");
    })
  ),
  "シ": ["sh", "i"], "チ": ["ch", "i"], "ツ": ["ts", "u"], "ジ": ["j", "i"], "ヂ": ["j", "i"], "ヅ": ["z", "u"],
  "フ": ["f", "u"], "ヴ": ["b", "u"], "ヲ": ["", "o"],
});

const small_kana_vowel_dictionary = Object.freeze({
  "ャ": "a", "ュ": "u", "ョ": "o", "ァ": "a", "ィ": "i", "ゥ": "u", "ェ": "e", "ォ": "o",
});
const palatalized_consonant_dictionary = Object.freeze({ s: "sh", z: "j", t: "ch", d: "j" });
const pause_character_set = new Set(Array.from("、。，．,.!！?？… 　"));
const special_mora_set = new Set(["ン", "ッ", "ー"]);
const trailing_particle_set = new Set(Array.from("モニガヲデヘテ"));
const long_vowel_expansion_dictionary = Object.freeze({ a: "ア", i: "イ", u: "ウ", e: "エイ", o: "オウ" });
const ha_lexical_exception_set = new Set(["ハハ", "チチハハ", "コノハ", "ソノハ", "アノハ", "ドノハ", "イロハ", "アロハ", "ヤマハ", "ナハ"]);
const no_to_mo_ou_blocker_regex = /^(?:ウエ(?![ンイ])|ウチ|ウシロ|ウラ|ウミ|ウタ(?![ンイ])|ウン|ウワサ|ウワギ|ウゴキ|ウサギ|ウナギ)/;
const no_only_ou_blocker_regex = /^(?:ウデ|ウソ|ウマ|ウシ)/;

// WHAT: Default Tokyo pitch-accent F0 contour parameters tuned for the kawaii preset.
// WHY: Defines register, pitch range (semitones), rise/fall intervals, downstep, declination, and question rise.
export const ACCENT_KAWAII = Object.freeze({
  reg: 335.0, rng: 9.2, jump: 4.8, fall: 5.2, sag: 1.0, lag: 1.0, rlag: 0.5,
  ds: 1.7, ds_h: 0.4, reset: 0.72, decl: 0.9, fin: 0.55, qrise: 5.8, sm: 32.0,
});

// WHAT: Tokenize Katakana input into an immutable array of moras and prosodic boundary markers ('/', '、', '?', "'", '#').
// WHY: Preserves accent markers and phrase boundaries cleanly before stripping them for acoustic mora parsing.
function splitMarked(input_text) {
  const accumulated_tokens_array = Array.from(toKata(input_text)).reduce((tokens_array, character) => {
    const last_token = tokens_array.length > 0 ? tokens_array[tokens_array.length - 1] : null;
    if (character === "'" || character === "’") return [...tokens_array, "'"];
    if (character === " " || character === "/" || character === "|") {
      return (last_token !== null && last_token !== "/" && last_token !== "、")
        ? [...tokens_array, "/"]
        : tokens_array;
    }
    if (character === "?" || character === "？") {
      if (last_token === "/" || last_token === "、") return [...tokens_array.slice(0, -1), "?"];
      return last_token !== null ? [...tokens_array, "?"] : tokens_array;
    }
    if (pause_character_set.has(character)) {
      if (last_token === "/") return [...tokens_array.slice(0, -1), "、"];
      return (last_token !== null && last_token !== "、" && last_token !== "?")
        ? [...tokens_array, "、"]
        : tokens_array;
    }
    if (small_kana_vowel_dictionary[character] && last_token !== null && !["、", "ッ", "ン", "ー", "'", "/"].includes(last_token)) {
      return [...tokens_array.slice(0, -1), last_token + character];
    }
    if (katakana_to_phoneme_dictionary[character] || character === "ッ" || character === "ン" || character === "ー" || character === "#") {
      return [...tokens_array, character];
    }
    return tokens_array;
  }, []);

  let trimmed_end_index = accumulated_tokens_array.length;
  while (trimmed_end_index > 0 && (accumulated_tokens_array[trimmed_end_index - 1] === "、" || accumulated_tokens_array[trimmed_end_index - 1] === "/")) {
    trimmed_end_index--;
  }
  return accumulated_tokens_array.slice(0, trimmed_end_index);
}

// WHAT: Extract clean Katakana text and explicit accent-phrase tuples [startMora, length, accentNucleus, isQuestion].
// WHY: Allows users to specify Tokyo pitch-accent nuclei (' or 0/#) and phrase cuts (/) directly inside input strings.
export function annotate(input_text) {
  const marked_tokens_array = splitMarked(String(input_text || "").replace(/0/g, "#"));
  const initial_annotation_state = {
    clean_tokens_array: [],
    phrase_tuples_array: [],
    active_phrase_tuple: null,
    mora_cursor: 0,
  };

  const final_annotation_state = marked_tokens_array.reduce((state, token, token_index) => {
    if (token === "、" || token === "/" || token === "?") {
      const updated_phrases = (token === "?" && state.active_phrase_tuple !== null)
        ? [
            ...state.phrase_tuples_array.slice(0, -1),
            [state.active_phrase_tuple[0], state.active_phrase_tuple[1], state.active_phrase_tuple[2], 1],
          ]
        : state.phrase_tuples_array;
      const updated_clean_tokens = (token === "、" || (token === "?" && token_index + 1 < marked_tokens_array.length))
        ? [...state.clean_tokens_array, "、"]
        : state.clean_tokens_array;
      return {
        ...state,
        clean_tokens_array: updated_clean_tokens,
        phrase_tuples_array: updated_phrases,
        active_phrase_tuple: null,
      };
    }
    if (token === "#") {
      if (state.active_phrase_tuple !== null && state.active_phrase_tuple[2] === null) {
        const flat_phrase = [state.active_phrase_tuple[0], state.active_phrase_tuple[1], 0, state.active_phrase_tuple[3]];
        return {
          ...state,
          phrase_tuples_array: [...state.phrase_tuples_array.slice(0, -1), flat_phrase],
          active_phrase_tuple: flat_phrase,
        };
      }
      return state;
    }
    if (token === "'") {
      if (state.active_phrase_tuple !== null) {
        const accented_phrase = [
          state.active_phrase_tuple[0],
          state.active_phrase_tuple[1],
          state.mora_cursor - state.active_phrase_tuple[0],
          state.active_phrase_tuple[3],
        ];
        return {
          ...state,
          phrase_tuples_array: [...state.phrase_tuples_array.slice(0, -1), accented_phrase],
          active_phrase_tuple: accented_phrase,
        };
      }
      return state;
    }

    const active_phrase = state.active_phrase_tuple === null
      ? [state.mora_cursor, 1, null, 0]
      : [state.active_phrase_tuple[0], state.active_phrase_tuple[1] + 1, state.active_phrase_tuple[2], state.active_phrase_tuple[3]];
    const next_phrases = state.active_phrase_tuple === null
      ? [...state.phrase_tuples_array, active_phrase]
      : [...state.phrase_tuples_array.slice(0, -1), active_phrase];

    return {
      clean_tokens_array: [...state.clean_tokens_array, token],
      phrase_tuples_array: next_phrases,
      active_phrase_tuple: active_phrase,
      mora_cursor: state.mora_cursor + 1,
    };
  }, initial_annotation_state);

  return [final_annotation_state.clean_tokens_array.join(""), final_annotation_state.phrase_tuples_array];
}

// WHAT: Infer default Japanese -3 mora pitch-accent nuclei for unannotated accent phrases.
// WHY: When no explicit accent marker is supplied, standard Tokyo Japanese favors an antepenultimate (-3) accent drop avoiding special moras.
function guessPhrases(mora_entries_array) {
  const segmented = mora_entries_array.reduce((state, mora_entry) => {
    const token = typeof mora_entry === "object" ? mora_entry.t : mora_entry;
    if (token === "'" || token === "/") return state;
    if (token === "、" || token === "?") {
      if (state.current_segment_array.length > 0) {
        return {
          segments_array: [...state.segments_array, state.current_segment_array],
          question_flags_array: [...state.question_flags_array, token === "?"],
          current_segment_array: [],
        };
      }
      if (token === "?" && state.question_flags_array.length > 0) {
        return {
          ...state,
          question_flags_array: [...state.question_flags_array.slice(0, -1), true],
        };
      }
      return state;
    }
    return { ...state, current_segment_array: [...state.current_segment_array, token] };
  }, { segments_array: [], question_flags_array: [], current_segment_array: [] });

  const final_segments_array = segmented.current_segment_array.length > 0
    ? [...segmented.segments_array, segmented.current_segment_array]
    : segmented.segments_array;
  const final_question_flags_array = segmented.current_segment_array.length > 0
    ? [...segmented.question_flags_array, false]
    : segmented.question_flags_array;

  return final_segments_array.reduce((accumulator, segment_tokens, segment_index) => {
    const segment_length = segment_tokens.length;
    const content_mora_count = segment_length - ((trailing_particle_set.has(segment_tokens[segment_length - 1]) && segment_length > 2) ? 1 : 0);
    let accent_position = content_mora_count >= 3 ? Math.max(1, content_mora_count - 2) : 1;
    while (accent_position > 1 && special_mora_set.has(segment_tokens[accent_position - 1])) {
      accent_position--;
    }
    return {
      phrase_tuples_array: [
        ...accumulator.phrase_tuples_array,
        [accumulator.mora_offset, segment_length, accent_position, final_question_flags_array[segment_index] ? 1 : 0],
      ],
      mora_offset: accumulator.mora_offset + segment_length,
    };
  }, { phrase_tuples_array: [], mora_offset: 0 }).phrase_tuples_array;
}

// WHAT: Detect whether a syllable-initial mora followed by a second mora forms a heavy (bimoraic) syllable.
// WHY: Heavy initial syllables in Japanese start higher and weaken the initial L->H pitch rise.
function isHeavyInitialSyllable(first_mora, second_mora) {
  return special_mora_set.has(second_mora.t)
    || (first_mora.v != null && (long_vowel_expansion_dictionary[first_mora.v] || "").includes(second_mora.t));
}

// WHAT: Generate a per-frame fundamental frequency (F0) contour in Hz from Japanese accent phrases and timing events.
// WHY: Implements Tokyo pitch-accent high/low targets, accent drops, downstep across phrases, declination, and question intonation.
export function f0Rule(mora_entries_array, frame_count, rule_options = {}) {
  const {
    phrases: input_phrases = null, question = false, reg = 340.0, rng = 8.0, jump = 4.0, fall = 5.0,
    sag = 1.0, lag = 1.0, rlag = 0.5, ds = 2.0, ds_h = 0.5, reset = 0.6, decl = 1.2, fin = 2.5, qrise = 5.0,
    sm = 35.0, fp_ms = 5.0, fit_range = true,
  } = rule_options;

  const mora_list = mora_entries_array.slice();
  const resolved_phrases = !input_phrases
    ? guessPhrases(mora_list)
    : (() => {
        const non_pause_tokens = mora_list.filter((mora_entry) => mora_entry.kind !== "pau").map((mora_entry) => mora_entry.t);
        return input_phrases.map((phrase_tuple) => (
          phrase_tuple[2] != null
            ? phrase_tuple.slice()
            : [
                phrase_tuple[0],
                phrase_tuple[1],
                guessPhrases(non_pause_tokens.slice(phrase_tuple[0], phrase_tuple[0] + phrase_tuple[1]))[0][2],
                ...phrase_tuple.slice(3),
              ]
        ));
      })();

  const non_pause_indices_array = mora_list.reduce((indices_array, mora_entry, mora_index) => (
    mora_entry.kind !== "pau" ? [...indices_array, mora_index] : indices_array
  ), []);

  const mora_semitone_targets = new Array(mora_list.length).fill(null);
  if (non_pause_indices_array.length && resolved_phrases.length) {
    let phrase_top_semitones = 0.0;
    for (let phrase_index = 0; phrase_index < resolved_phrases.length; phrase_index++) {
      const [phrase_start, phrase_length, accent_position, question_flag] = resolved_phrases[phrase_index];
      if (phrase_index > 0) {
        const [prev_start, prev_length, prev_accent] = resolved_phrases[phrase_index - 1];
        const prev_end_mora_idx = non_pause_indices_array[prev_start + prev_length - 1];
        const current_start_mora_idx = non_pause_indices_array[phrase_start];
        phrase_top_semitones -= prev_accent ? ds : ds_h;
        const has_pause_between = mora_list
          .slice(prev_end_mora_idx + 1, current_start_mora_idx)
          .some((mora_entry) => mora_entry.kind === "pau");
        if (has_pause_between) phrase_top_semitones *= (1 - reset);
      }

      const high_level = phrase_top_semitones;
      const low_level = phrase_top_semitones - jump;
      const has_weak_initial_rise = phrase_length > 1
        && isHeavyInitialSyllable(mora_list[non_pause_indices_array[phrase_start]], mora_list[non_pause_indices_array[phrase_start + 1]]);

      for (let offset_in_phrase = 0; offset_in_phrase < phrase_length; offset_in_phrase++) {
        const target_mora_idx = non_pause_indices_array[phrase_start + offset_in_phrase];
        const position_in_phrase = offset_in_phrase + 1;
        let start_semitone;
        let end_semitone;
        if (accent_position === 1 && position_in_phrase === 1) {
          start_semitone = end_semitone = high_level;
        } else if (accent_position && position_in_phrase > accent_position) {
          const drop_semitones = fall + sag * (position_in_phrase - accent_position - 1);
          start_semitone = end_semitone = high_level - drop_semitones;
          if (position_in_phrase === accent_position + 1) start_semitone = high_level - fall * (1 - lag);
        } else if (position_in_phrase === 1) {
          start_semitone = end_semitone = has_weak_initial_rise ? (high_level - jump * 0.45) : low_level;
          if (phrase_length === 1) start_semitone = end_semitone = high_level - 1.0;
        } else {
          start_semitone = end_semitone = high_level;
          if (position_in_phrase === 2 && !has_weak_initial_rise) start_semitone = high_level - jump * rlag;
        }
        mora_semitone_targets[target_mora_idx] = [start_semitone, end_semitone];
      }

      if (question_flag) {
        const phrase_last_mora_idx = non_pause_indices_array[phrase_start + phrase_length - 1];
        mora_semitone_targets[phrase_last_mora_idx] = [
          mora_semitone_targets[phrase_last_mora_idx][0],
          mora_semitone_targets[phrase_last_mora_idx][0] + qrise,
        ];
      }
    }

    const utterance_last_idx = non_pause_indices_array[non_pause_indices_array.length - 1];
    if (question) {
      mora_semitone_targets[utterance_last_idx] = [
        mora_semitone_targets[utterance_last_idx][0],
        mora_semitone_targets[utterance_last_idx][0] + qrise,
      ];
    } else if (!resolved_phrases[resolved_phrases.length - 1][3]) {
      mora_semitone_targets[utterance_last_idx] = [
        mora_semitone_targets[utterance_last_idx][0],
        mora_semitone_targets[utterance_last_idx][0] - fin,
      ];
      if (non_pause_indices_array.length > 1) {
        const penultimate_idx = non_pause_indices_array[non_pause_indices_array.length - 2];
        mora_semitone_targets[penultimate_idx] = [
          mora_semitone_targets[penultimate_idx][0],
          mora_semitone_targets[penultimate_idx][1] - fin * 0.25,
        ];
      }
    }
  }

  const keyframe_pairs_array = mora_list.reduce((pairs, mora_entry, mora_index) => {
    const level_pair = mora_semitone_targets[mora_index];
    if (level_pair === null) return pairs;
    const onset_sec = (mora_entry.e - mora_entry.b < 0.02) ? mora_entry.a : mora_entry.b;
    return [
      ...pairs,
      { time_sec: onset_sec, value_st: level_pair[0] },
      { time_sec: mora_entry.e, value_st: level_pair[1] },
    ];
  }, []);

  if (!keyframe_pairs_array.length) return new Array(frame_count).fill(0.0);

  const initial_time_sec = keyframe_pairs_array[0].time_sec;
  const keyframe_times_array = keyframe_pairs_array.map((pair) => pair.time_sec);
  const keyframe_values_array = keyframe_pairs_array.map((pair) => pair.value_st - decl * (pair.time_sec - initial_time_sec));

  const frame_period_sec = fp_ms / 1000.0;
  const interpolated_semitones = new Array(frame_count);
  let keyframe_cursor = 0;
  for (let frame_index = 0; frame_index < frame_count; frame_index++) {
    const frame_time_sec = frame_index * frame_period_sec;
    if (frame_time_sec <= keyframe_times_array[0]) {
      interpolated_semitones[frame_index] = keyframe_values_array[0];
      continue;
    }
    if (frame_time_sec >= keyframe_times_array[keyframe_times_array.length - 1]) {
      interpolated_semitones[frame_index] = keyframe_values_array[keyframe_values_array.length - 1];
      continue;
    }
    while (keyframe_times_array[keyframe_cursor + 1] < frame_time_sec) keyframe_cursor++;
    const left_time_sec = keyframe_times_array[keyframe_cursor];
    const right_time_sec = keyframe_times_array[keyframe_cursor + 1];
    const interp_weight = right_time_sec <= left_time_sec ? 0.0 : (frame_time_sec - left_time_sec) / (right_time_sec - left_time_sec);
    interpolated_semitones[frame_index] = keyframe_values_array[keyframe_cursor]
      + interp_weight * (keyframe_values_array[keyframe_cursor + 1] - keyframe_values_array[keyframe_cursor]);
  }

  const smoothed_semitones = smoothTri(interpolated_semitones, Math.max(1, Math.trunc(sm / fp_ms)));
  const sorted_semitones = smoothed_semitones.toSorted((left_value, right_value) => left_value - right_value);
  const range_scale = (fit_range && rng)
    ? (() => {
        const fifth_percentile = sorted_semitones[Math.trunc(0.05 * (sorted_semitones.length - 1))];
        const ninety_fifth_percentile = sorted_semitones[Math.trunc(0.95 * (sorted_semitones.length - 1))];
        return (ninety_fifth_percentile - fifth_percentile > 1e-6) ? (rng / (ninety_fifth_percentile - fifth_percentile)) : 1.0;
      })()
    : 1.0;

  const scaled_semitones = range_scale === 1.0
    ? smoothed_semitones
    : smoothed_semitones.map((semitone_value) => semitone_value * range_scale);
  const scaled_sum = scaled_semitones.reduce((sum, semitone_value) => sum + semitone_value, 0.0);
  const mean_semitones = scaled_sum / sorted_semitones.length;
  return scaled_semitones.map((semitone_value) => reg * Math.pow(2.0, (semitone_value - mean_semitones) / 12.0));
}

// WHAT: Parse input text into Katakana moras and apply Japanese phonological rules (particle 'ha'->'wa', 'ou'/'ei' vowel lengthening).
// WHY: Ensures natural Japanese pronunciation from orthography without requiring pre-phonemicized input.
function parseMoras(input_text) {
  const normalized_katakana_text = toKata(String(input_text || ""))
    .replace(/([アカサタナハマヤラワガザダバパ])ァ/g, "$1ー")
    .replace(/([イキシチニヒミリギジヂビピ])ィ/g, "$1ー")
    .replace(/([ウクスツヌフムユルグズヅブプ])ゥ/g, "$1ー")
    .replace(/([エケセテネヘメレゲゼデベペ])ェ/g, "$1ー")
    .replace(/([オコソトノホモヨロゴゾドボポ])ォ/g, "$1ー");

  const parsed_state = Array.from(normalized_katakana_text).reduce((state, character) => {
    if (character === "'" || character === "’" || character === "0" || character === "#") return state;
    if (character === "/" || character === "|") {
      if (state.mora_ordinal > 0) state.phrase_cut_ordinals_set.add(state.mora_ordinal);
      return state;
    }
    if (pause_character_set.has(character)) {
      const last_mora = state.mora_tokens_array.length > 0 ? state.mora_tokens_array[state.mora_tokens_array.length - 1] : null;
      return (last_mora !== null && last_mora !== "、")
        ? { ...state, mora_tokens_array: [...state.mora_tokens_array, "、"] }
        : state;
    }
    if (small_kana_vowel_dictionary[character] && state.mora_tokens_array.length > 0) {
      const last_mora = state.mora_tokens_array[state.mora_tokens_array.length - 1];
      if (!["、", "ッ", "ン", "ー"].includes(last_mora)) {
        return {
          ...state,
          mora_tokens_array: [...state.mora_tokens_array.slice(0, -1), last_mora + character],
        };
      }
      return state;
    }
    if (katakana_to_phoneme_dictionary[character] || character === "ッ" || character === "ン" || character === "ー") {
      return {
        ...state,
        mora_tokens_array: [...state.mora_tokens_array, character],
        mora_ordinal: state.mora_ordinal + 1,
      };
    }
    return state;
  }, { mora_tokens_array: [], phrase_cut_ordinals_set: new Set(), mora_ordinal: 0 });

  let trim_start = 0;
  let trim_end = parsed_state.mora_tokens_array.length;
  while (trim_start < trim_end && parsed_state.mora_tokens_array[trim_start] === "、") trim_start++;
  while (trim_end > trim_start && parsed_state.mora_tokens_array[trim_end - 1] === "、") trim_end--;
  const trimmed_moras = parsed_state.mora_tokens_array.slice(trim_start, trim_end);

  const chunked_state = trimmed_moras.reduce((state, mora_token, mora_index) => {
    if (mora_token === "、") {
      return state.current_chunk_indices.length > 0
        ? { ...state, index_chunks_array: [...state.index_chunks_array, state.current_chunk_indices], current_chunk_indices: [] }
        : state;
    }
    const split_before_current = parsed_state.phrase_cut_ordinals_set.has(state.mora_ordinal) && state.current_chunk_indices.length > 0;
    const next_chunks = split_before_current
      ? [...state.index_chunks_array, state.current_chunk_indices]
      : state.index_chunks_array;
    const next_chunk = split_before_current ? [mora_index] : [...state.current_chunk_indices, mora_index];
    return {
      index_chunks_array: next_chunks,
      current_chunk_indices: next_chunk,
      mora_ordinal: state.mora_ordinal + 1,
    };
  }, { index_chunks_array: [], current_chunk_indices: [], mora_ordinal: 0 });

  const all_index_chunks = chunked_state.current_chunk_indices.length > 0
    ? [...chunked_state.index_chunks_array, chunked_state.current_chunk_indices]
    : chunked_state.index_chunks_array;

  // WHAT: Build an index->replacement dictionary for phrase-final particle 'ha'->'wa' and long vowel 'ou'/'ei'->'ー'.
  // WHY: Keeps `trimmed_moras` immutable while applying Japanese phonological rewrites per phrase chunk.
  const replacement_by_index = new Map();
  for (const chunk_indices of all_index_chunks) {
    if (chunk_indices.length >= 2 && trimmed_moras[chunk_indices[chunk_indices.length - 1]] === "ハ") {
      const preceding_mora = trimmed_moras[chunk_indices[chunk_indices.length - 2]];
      const chunk_string = chunk_indices.map((index) => trimmed_moras[index]).join("");
      if (preceding_mora !== "ッ" && !ha_lexical_exception_set.has(chunk_string)) {
        replacement_by_index.set(chunk_indices[chunk_indices.length - 1], "ワ");
      }
    }
    let previous_vowel = null;
    for (let position = 0; position < chunk_indices.length; position++) {
      const token_index = chunk_indices[position];
      const current_token = replacement_by_index.get(token_index) || trimmed_moras[token_index];
      if (current_token === "ウ" && previous_vowel === "o") {
        const prev_token = position > 0 ? (replacement_by_index.get(chunk_indices[position - 1]) || trimmed_moras[chunk_indices[position - 1]]) : "";
        const prev2_token = position > 1 ? (replacement_by_index.get(chunk_indices[position - 2]) || trimmed_moras[chunk_indices[position - 2]]) : "";
        const tail_string = chunk_indices.slice(position).map((index) => replacement_by_index.get(index) || trimmed_moras[index]).join("");
        const is_blocked = prev_token === "ヲ" || (position >= 2 && (
          (prev_token === "ノ" && (no_to_mo_ou_blocker_regex.test(tail_string) || no_only_ou_blocker_regex.test(tail_string))) ||
          (prev2_token !== "ン" && (prev_token === "ト" || prev_token === "モ") && no_to_mo_ou_blocker_regex.test(tail_string))
        ));
        if (!is_blocked) replacement_by_index.set(token_index, "ー");
      } else if (current_token === "イ" && previous_vowel === "e") {
        replacement_by_index.set(token_index, "ー");
      }
      const decoded = decodeMora(replacement_by_index.get(token_index) || trimmed_moras[token_index]);
      previous_vowel = (decoded.kind === "Q" || decoded.kind === "N") ? null : (decoded.v || previous_vowel);
    }
  }

  return trimmed_moras.map((mora_token, token_index) => replacement_by_index.get(token_index) || mora_token);
}

// WHAT: Decode a single Katakana mora string into its structural kind, consonant, vowel, and palatalization flag.
// WHY: Drives both timing durations and vocal-tract articulatory targets in `buildScore`.
function decodeMora(mora_token) {
  if (mora_token === "、") return { kind: "pau", c: "", v: null, pal: false };
  if (mora_token === "ッ") return { kind: "Q", c: "", v: null, pal: false };
  if (mora_token === "ン") return { kind: "N", c: "", v: null, pal: false };
  if (mora_token === "ー") return { kind: "long", c: "", v: null, pal: false };
  if (mora_token.length === 2 && small_kana_vowel_dictionary[mora_token[1]] && katakana_to_phoneme_dictionary[mora_token[0]]) {
    const [base_consonant] = katakana_to_phoneme_dictionary[mora_token[0]];
    const target_vowel = small_kana_vowel_dictionary[mora_token[1]];
    if (base_consonant === "sh" || base_consonant === "ch" || base_consonant === "j") {
      return { kind: "CV", c: base_consonant, v: target_vowel, pal: false };
    }
    if ("ャュョ".includes(mora_token[1])) {
      if (palatalized_consonant_dictionary[base_consonant]) {
        return { kind: "CV", c: palatalized_consonant_dictionary[base_consonant], v: target_vowel, pal: false };
      }
      return { kind: "CV", c: base_consonant, v: target_vowel, pal: true };
    }
    return { kind: "CV", c: base_consonant || (mora_token[0] === "イ" ? "y" : "w"), v: target_vowel, pal: false };
  }
  const [consonant, vowel] = katakana_to_phoneme_dictionary[mora_token] || ["", "a"];
  return { kind: "CV", c: consonant, v: vowel, pal: false };
}

// WHAT: Convert Japanese text into timed phonetic events with coarticulated mora durations and high-vowel devoicing flags.
// WHY: Isolates Japanese mora timing rules from the shared 5ms articulatory trajectory builder in `articulatory_score.mjs`.
export function buildJapaneseEvents(input_text, rate, pau_s, flatTiming, consonant_duration_dictionary) {
  const parsed_mora_tokens = parseMoras(input_text);
  const decoded_moras_array = parsed_mora_tokens.map((mora_token, mora_index) => ({
    raw: mora_token,
    ...decodeMora(mora_token),
    idx: mora_index,
  }));

  const vowel_duration_dictionary = Object.freeze({ a: 0.094, e: 0.090, i: 0.086, o: 0.096, u: 0.086 });
  const phrase_lengths_array = new Int32Array(decoded_moras_array.length);
  for (let scan_index = 0; scan_index < decoded_moras_array.length; ) {
    if (decoded_moras_array[scan_index].kind === "pau") { scan_index++; continue; }
    let phrase_end_index = scan_index;
    while (phrase_end_index < decoded_moras_array.length && decoded_moras_array[phrase_end_index].kind !== "pau") phrase_end_index++;
    for (let fill_index = scan_index; fill_index < phrase_end_index; fill_index++) {
      phrase_lengths_array[fill_index] = phrase_end_index - scan_index;
    }
    scan_index = phrase_end_index;
  }

  const pre_silence_sec = 0.42;
  const post_silence_sec = 0.36;

  // WHAT: Fold decoded moras into a timed sequence of acoustic events with coarticulated durations and devoicing flags.
  // WHY: Pure reduction builds `events` without in-place `.push()` mutations while tracking cumulative utterance time.
  const timeline_state = decoded_moras_array.reduce((state, decoded_mora, mora_index) => {
    const prev_mora = decoded_moras_array[mora_index - 1];
    const next_mora = decoded_moras_array[mora_index + 1];
    const next2_mora = decoded_moras_array[mora_index + 2];
    const is_phrase_start = !prev_mora || prev_mora.kind === "pau";
    const is_phrase_end = !next_mora || next_mora.kind === "pau";
    const is_utterance_end = mora_index === decoded_moras_array.length - 1;
    const phrase_len = phrase_lengths_array[mora_index];
    const current_time_sec = state.current_time_sec;

    if (decoded_mora.kind === "pau") {
      const prev_phrase_len = mora_index > 0 ? phrase_lengths_array[mora_index - 1] : 3;
      const next_phrase_len = mora_index + 1 < decoded_moras_array.length ? phrase_lengths_array[mora_index + 1] : 3;
      const pause_duration_sec = (prev_phrase_len <= 1 && next_phrase_len <= 1) ? 0.17 : ((prev_phrase_len <= 1 || next_phrase_len <= 1) ? 0.16 : pau_s);
      return {
        events_array: [
          ...state.events_array,
          { ...decoded_mora, a: current_time_sec, cEnd: current_time_sec, e: current_time_sec + pause_duration_sec, pLen: 0, isPhraseStart: false, isPhraseEnd: false, isUttEnd: false },
        ],
        current_time_sec: current_time_sec + pause_duration_sec,
      };
    }
    if (decoded_mora.kind === "Q") {
      const geminate_duration_sec = 0.084 * rate;
      const next_place = next_mora ? effPlace(next_mora.c, next_mora.v, next_mora.pal) : "alv";
      return {
        events_array: [
          ...state.events_array,
          { ...decoded_mora, a: current_time_sec, cEnd: current_time_sec + geminate_duration_sec, e: current_time_sec + geminate_duration_sec, pLen: phrase_len, nextPlace: next_place || "alv", isPhraseStart: false, isPhraseEnd: false, isUttEnd: false },
        ],
        current_time_sec: current_time_sec + geminate_duration_sec,
      };
    }
    if (decoded_mora.kind === "N") {
      const nasal_duration_sec = (flatTiming ? 0.098 : (is_phrase_end && phrase_len >= 2 ? 0.118 : 0.096)) * rate;
      const next_place = next_mora && next_mora.kind === "CV" ? effPlace(next_mora.c, next_mora.v, next_mora.pal) : null;
      const nasal_place = (next_place === "lab" || next_place === "alv" || next_place === "pal" || next_place === "vel" || next_place === "velA" || next_place === "velF") ? next_place : "uvl";
      return {
        events_array: [
          ...state.events_array,
          { ...decoded_mora, a: current_time_sec, cEnd: current_time_sec, e: current_time_sec + nasal_duration_sec, pLen: phrase_len, nPlace: nasal_place, isPhraseStart: is_phrase_start, isPhraseEnd: is_phrase_end, isUttEnd: is_utterance_end },
        ],
        current_time_sec: current_time_sec + nasal_duration_sec,
      };
    }
    if (decoded_mora.kind === "long") {
      const preceding_vowel = state.events_array.toReversed().find((event_item) => event_item.v)?.v || "a";
      const long_duration_sec = (flatTiming ? 0.098 : 0.100) * rate;
      return {
        events_array: [
          ...state.events_array,
          { ...decoded_mora, v: preceding_vowel, a: current_time_sec, cEnd: current_time_sec, e: current_time_sec + long_duration_sec, pLen: phrase_len, isPhraseStart: is_phrase_start, isPhraseEnd: is_phrase_end, isUttEnd: is_utterance_end },
        ],
        current_time_sec: current_time_sec + long_duration_sec,
      };
    }

    const consonant_duration_sec = (flatTiming ? (decoded_mora.c ? 0.072 : 0.0) : (consonant_duration_dictionary[decoded_mora.c] || 0.0)) * rate;
    let vowel_duration_sec = (flatTiming ? 0.092 : (vowel_duration_dictionary[decoded_mora.v] || 0.088)) * rate;
    if (!flatTiming && is_phrase_start && phrase_len >= 2) vowel_duration_sec *= 0.94;
    if (is_utterance_end) vowel_duration_sec *= 1.48;
    else if (is_phrase_end && phrase_len >= 2) vowel_duration_sec *= 1.28;
    else if (is_phrase_end && phrase_len === 1) vowel_duration_sec *= 2.05;

    // True Japanese devoicing: only before voiceless obstruent or geminate+voiceless (NOT su-zzo!)
    const followed_by_voiceless = next_mora && (
      (next_mora.kind === "CV" && voiceless_consonant_set.has(next_mora.c)) ||
      (next_mora.kind === "Q" && next2_mora && next2_mora.kind === "CV" && voiceless_consonant_set.has(next2_mora.c))
    );
    const prev_was_devoiced = state.events_array.length > 0 && state.events_array[state.events_array.length - 1].devoiced;
    const is_final_su_or_shi = is_utterance_end && (decoded_mora.c === "s" || decoded_mora.c === "sh") && (decoded_mora.v === "u" || decoded_mora.v === "i");
    const is_devoiced = !flatTiming && !prev_was_devoiced && (decoded_mora.v === "i" || decoded_mora.v === "u") && voiceless_consonant_set.has(decoded_mora.c) && (is_final_su_or_shi || followed_by_voiceless);
    if (is_devoiced) vowel_duration_sec = Math.min(vowel_duration_sec, 0.044 * rate);

    return {
      events_array: [
        ...state.events_array,
        {
          ...decoded_mora,
          a: current_time_sec,
          cEnd: current_time_sec + consonant_duration_sec,
          e: current_time_sec + consonant_duration_sec + vowel_duration_sec,
          pLen: phrase_len,
          devoiced: is_devoiced,
          isPhraseStart: is_phrase_start,
          isPhraseEnd: is_phrase_end,
          isUttEnd: is_utterance_end,
        },
      ],
      current_time_sec: current_time_sec + consonant_duration_sec + vowel_duration_sec,
    };
  }, { events_array: [], current_time_sec: pre_silence_sec });

  return {
    events: timeline_state.events_array,
    total_duration_sec: timeline_state.current_time_sec + post_silence_sec,
  };
}
