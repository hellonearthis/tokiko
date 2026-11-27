/**
 * nze_phonology.mjs — New Zealand English (NZE) Grapheme-to-Phoneme Dictionaries, Timing & Intonation
 *
 * Pure functional front-end encoding NZE phonological characteristics:
 * - Short Front Vowel Shift (KIT centralized IH, DRESS raised EH, TRAP raised AE)
 * - NEAR-SQUARE merger (I@ for beer/bear, here/hair), non-rhoticity, wine-whine merger (wh->w)
 * - Coda L-vocalization (l_dark -> UH) and intervocalic T-flapping ([t] -> [r])
 */
import { frame_period_ms, smoothTri } from "./vocal_tract_geometry.mjs";

// WHAT: Frozen New Zealand English (NZE) diphthong decomposition table mapping diphthong symbols to [onset, offglide] monophthongs.
// WHY: Models dynamic NZE glide trajectories (raised FACE [æe], backed PRICE [ɑe], fronted MOUTH [æɔ], centralized GOAT [ɐʉ], merged NEAR-SQUARE [iə]).
export const NZE_DIPHTHONG_DICTIONARY = Object.freeze({
  EI: Object.freeze(["AE", "EH"]),
  AI: Object.freeze(["AA", "EH"]),
  OI: Object.freeze(["AO", "EH"]),
  OU: Object.freeze(["AH", "UW"]),
  AU: Object.freeze(["AE", "AO"]),
  "I@": Object.freeze(["IY", "AX"]),
  "U@": Object.freeze(["UW", "AX"]),
});

// WHAT: Categorized frozen sub-dictionaries for function words, numbers, irregular English words, and Kiwi/Māori vocabulary.
// WHY: Separating domain word classes improves maintainability while composing cleanly into `NZE_WORD_EXCEPTION_DICTIONARY`.
const nze_function_words_dictionary = Object.freeze({
  the: Object.freeze(["dh", "AX"]),
  of: Object.freeze(["OH", "v"]),
  to: Object.freeze(["t", "UW"]),
  and: Object.freeze(["AE", "n", "d"]),
  a: Object.freeze(["AX"]),
  in: Object.freeze(["IH", "n"]),
  is: Object.freeze(["IH", "z"]),
  you: Object.freeze(["y", "UW"]),
  that: Object.freeze(["dh", "AE", "t"]),
  it: Object.freeze(["IH", "t"]),
  he: Object.freeze(["h", "IY"]),
  was: Object.freeze(["w", "OH", "z"]),
  for: Object.freeze(["f", "AO"]),
  on: Object.freeze(["OH", "n"]),
  are: Object.freeze(["AA"]),
  as: Object.freeze(["AE", "z"]),
  with: Object.freeze(["w", "IH", "dh"]),
  his: Object.freeze(["h", "IH", "z"]),
  they: Object.freeze(["dh", "EI"]),
  i: Object.freeze(["AI"]),
  at: Object.freeze(["AE", "t"]),
  be: Object.freeze(["b", "IY"]),
  this: Object.freeze(["dh", "IH", "s"]),
  have: Object.freeze(["h", "AE", "v"]),
  from: Object.freeze(["f", "r_en", "OH", "m"]),
  or: Object.freeze(["AO"]),
  had: Object.freeze(["h", "AE", "d"]),
  by: Object.freeze(["b", "AI"]),
  but: Object.freeze(["b", "AH", "t"]),
  not: Object.freeze(["n", "OH", "t"]),
  what: Object.freeze(["w", "OH", "t"]),
  all: Object.freeze(["AO", "l_dark"]),
  were: Object.freeze(["w", "ER"]),
  we: Object.freeze(["w", "IY"]),
  when: Object.freeze(["w", "EH", "n"]),
  your: Object.freeze(["y", "AO"]),
  can: Object.freeze(["k", "AE", "n"]),
  there: Object.freeze(["dh", "I@"]),
  their: Object.freeze(["dh", "I@"]),
  each: Object.freeze(["IY", "ch"]),
  which: Object.freeze(["w", "IH", "ch"]),
  she: Object.freeze(["sh", "IY"]),
  do: Object.freeze(["d", "UW"]),
  does: Object.freeze(["d", "AH", "z"]),
  done: Object.freeze(["d", "AH", "n"]),
  how: Object.freeze(["h", "AU"]),
  if: Object.freeze(["IH", "f"]),
  will: Object.freeze(["w", "IH", "l_dark"]),
  up: Object.freeze(["AH", "p"]),
  other: Object.freeze(["AH", "dh", "AX"]),
  about: Object.freeze(["AX", "b", "AU", "t"]),
  out: Object.freeze(["AU", "t"]),
  many: Object.freeze(["m", "EH", "n", "IY"]),
  any: Object.freeze(["EH", "n", "IY"]),
  then: Object.freeze(["dh", "EH", "n"]),
  them: Object.freeze(["dh", "EH", "m"]),
  these: Object.freeze(["dh", "IY", "z"]),
  those: Object.freeze(["dh", "OU", "z"]),
  so: Object.freeze(["s", "OU"]),
  some: Object.freeze(["s", "AH", "m"]),
  her: Object.freeze(["h", "ER"]),
  would: Object.freeze(["w", "UH", "d"]),
  could: Object.freeze(["k", "UH", "d"]),
  should: Object.freeze(["sh", "UH", "d"]),
  him: Object.freeze(["h", "IH", "m"]),
  into: Object.freeze(["IH", "n", "t", "UW"]),
  has: Object.freeze(["h", "AE", "z"]),
  who: Object.freeze(["h", "UW"]),
  its: Object.freeze(["IH", "t", "s"]),
  now: Object.freeze(["n", "AU"]),
  did: Object.freeze(["d", "IH", "d"]),
  my: Object.freeze(["m", "AI"]),
  than: Object.freeze(["dh", "AE", "n"]),
  where: Object.freeze(["w", "I@"]),
  why: Object.freeze(["w", "AI"]),
  yes: Object.freeze(["y", "EH", "s"]),
  no: Object.freeze(["n", "OU"]),
});

const nze_number_words_dictionary = Object.freeze({
  one: Object.freeze(["w", "AH", "n"]),
  two: Object.freeze(["t", "UW"]),
  three: Object.freeze(["th", "r_en", "IY"]),
  four: Object.freeze(["f", "AO"]),
  five: Object.freeze(["f", "AI", "v"]),
  six: Object.freeze(["s", "IH", "k", "s"]),
  seven: Object.freeze(["s", "EH", "v", "AX", "n"]),
  eight: Object.freeze(["EI", "t"]),
  nine: Object.freeze(["n", "AI", "n"]),
  ten: Object.freeze(["t", "EH", "n"]),
  first: Object.freeze(["f", "ER", "s", "t"]),
});

const nze_irregular_words_dictionary = Object.freeze({
  word: Object.freeze(["w", "ER", "d"]),
  said: Object.freeze(["s", "EH", "d"]),
  says: Object.freeze(["s", "EH", "z"]),
  use: Object.freeze(["y", "UW", "z"]),
  make: Object.freeze(["m", "EI", "k"]),
  like: Object.freeze(["l", "AI", "k"]),
  time: Object.freeze(["t", "AI", "m"]),
  look: Object.freeze(["l", "UH", "k"]),
  book: Object.freeze(["b", "UH", "k"]),
  good: Object.freeze(["g", "UH", "d"]),
  foot: Object.freeze(["f", "UH", "t"]),
  wood: Object.freeze(["w", "UH", "d"]),
  more: Object.freeze(["m", "AO"]),
  write: Object.freeze(["r_en", "AI", "t"]),
  go: Object.freeze(["g", "OU"]),
  see: Object.freeze(["s", "IY"]),
  know: Object.freeze(["n", "OU"]),
  way: Object.freeze(["w", "EI"]),
  people: Object.freeze(["p", "IY", "p", "AX", "l_dark"]),
  water: Object.freeze(["w", "AO", "r", "AX"]),
  better: Object.freeze(["b", "EH", "r", "AX"]),
  little: Object.freeze(["l", "IH", "r", "AX", "l_dark"]),
  been: Object.freeze(["b", "IY", "n"]),
  call: Object.freeze(["k", "AO", "l_dark"]),
  oil: Object.freeze(["OI", "l_dark"]),
  find: Object.freeze(["f", "AI", "n", "d"]),
  long: Object.freeze(["l", "OH", "ng"]),
  down: Object.freeze(["d", "AU", "n"]),
  day: Object.freeze(["d", "EI"]),
  get: Object.freeze(["g", "EH", "t"]),
  give: Object.freeze(["g", "IH", "v"]),
  live: Object.freeze(["l", "IH", "v"]),
  love: Object.freeze(["l", "AH", "v"]),
  move: Object.freeze(["m", "UW", "v"]),
  come: Object.freeze(["k", "AH", "m"]),
  made: Object.freeze(["m", "EI", "d"]),
  may: Object.freeze(["m", "EI"]),
  part: Object.freeze(["p", "AA", "t"]),
  hello: Object.freeze(["h", "AX", "l", "OU"]),
  world: Object.freeze(["w", "ER", "l_dark", "d"]),
  new: Object.freeze(["n", "y", "UW"]),
  milk: Object.freeze(["m", "IH", "l_dark", "k"]),
  school: Object.freeze(["s", "k", "UW", "l_dark"]),
  speak: Object.freeze(["s", "p", "IY", "k"]),
  speaking: Object.freeze(["s", "p", "IY", "k", "IH", "ng"]),
  voice: Object.freeze(["v", "OI", "s"]),
  javascript: Object.freeze(["j", "AA", "v", "AX", "s", "k", "r_en", "IH", "p", "t"]),
  english: Object.freeze(["IH", "ng", "g", "l", "IH", "sh"]),
  japanese: Object.freeze(["j", "AE", "p", "AX", "n", "IY", "z"]),
  very: Object.freeze(["v", "EH", "r_en", "IY"]),
  really: Object.freeze(["r_en", "I@", "l", "IY"]),
  today: Object.freeze(["t", "AX", "d", "EI"]),
  tomorrow: Object.freeze(["t", "AX", "m", "OH", "r_en", "OU"]),
  through: Object.freeze(["th", "r_en", "UW"]),
  though: Object.freeze(["dh", "OU"]),
  thought: Object.freeze(["th", "AO", "t"]),
  enough: Object.freeze(["IH", "n", "AH", "f"]),
  laugh: Object.freeze(["l", "AA", "f"]),
  woman: Object.freeze(["w", "UH", "m", "AX", "n"]),
  women: Object.freeze(["w", "IH", "m", "IH", "n"]),
  head: Object.freeze(["h", "EH", "d"]),
  bread: Object.freeze(["b", "r_en", "EH", "d"]),
  dead: Object.freeze(["d", "EH", "d"]),
  read: Object.freeze(["r_en", "IY", "d"]),
  red: Object.freeze(["r_en", "EH", "d"]),
  sure: Object.freeze(["sh", "U@"]),
  sugar: Object.freeze(["sh", "UH", "g", "AX"]),
  eye: Object.freeze(["AI"]),
  buy: Object.freeze(["b", "AI"]),
  guy: Object.freeze(["g", "AI"]),
  key: Object.freeze(["k", "IY"]),
  money: Object.freeze(["m", "AH", "n", "IY"]),
  work: Object.freeze(["w", "ER", "k"]),
  nothing: Object.freeze(["n", "AH", "th", "IH", "ng"]),
  something: Object.freeze(["s", "AH", "m", "th", "IH", "ng"]),
  everyone: Object.freeze(["EH", "v", "r_en", "IY", "w", "AH", "n"]),
  welcome: Object.freeze(["w", "EH", "l_dark", "k", "AX", "m"]),
  same: Object.freeze(["s", "EI", "m"]),
  sound: Object.freeze(["s", "AU", "n", "d"]),
  sounds: Object.freeze(["s", "AU", "n", "d", "z"]),
  morning: Object.freeze(["m", "AO", "n", "IH", "ng"]),
  night: Object.freeze(["n", "AI", "t"]),
  please: Object.freeze(["p", "l", "IY", "z"]),
  thank: Object.freeze(["th", "AE", "ng", "k"]),
  thanks: Object.freeze(["th", "AE", "ng", "k", "s"]),
  sorry: Object.freeze(["s", "OH", "r_en", "IY"]),
  friend: Object.freeze(["f", "r_en", "EH", "n", "d"]),
  car: Object.freeze(["k", "AA"]),
  think: Object.freeze(["th", "IH", "ng", "k"]),
  sing: Object.freeze(["s", "IH", "ng"]),
  trap: Object.freeze(["t", "r_en", "AE", "p"]),
});

const nze_kiwi_maori_words_dictionary = Object.freeze({
  zealand: Object.freeze(["z", "IY", "l", "AX", "n", "d"]),
  kiwi: Object.freeze(["k", "IY", "w", "IY"]),
  kia: Object.freeze(["k", "IY", "AA"]),
  ora: Object.freeze(["AO", "r", "AA"]),
  auckland: Object.freeze(["AO", "k", "l", "AX", "n", "d"]),
  wellington: Object.freeze(["w", "EH", "l", "IH", "ng", "t", "AX", "n"]),
  christchurch: Object.freeze(["k", "r_en", "AI", "s", "t", "ch", "ER", "ch"]),
  aotearoa: Object.freeze(["AU", "t", "EH", "AA", "r", "OU", "AA"]),
  fish: Object.freeze(["f", "IH", "sh"]),
  chips: Object.freeze(["ch", "IH", "p", "s"]),
  pen: Object.freeze(["p", "EH", "n"]),
  pin: Object.freeze(["p", "IH", "n"]),
  yeah: Object.freeze(["y", "I@"]),
  nah: Object.freeze(["n", "AA"]),
  mate: Object.freeze(["m", "EI", "t"]),
  bro: Object.freeze(["b", "r_en", "OU"]),
  sweet: Object.freeze(["s", "w", "IY", "t"]),
  choice: Object.freeze(["ch", "OI", "s"]),
  chur: Object.freeze(["ch", "ER"]),
  cheers: Object.freeze(["ch", "I@", "z"]),
  heaps: Object.freeze(["h", "IY", "p", "s"]),
  here: Object.freeze(["h", "I@"]),
  hair: Object.freeze(["h", "I@"]),
  beer: Object.freeze(["b", "I@"]),
  bear: Object.freeze(["b", "I@"]),
  near: Object.freeze(["n", "I@"]),
  square: Object.freeze(["s", "k", "w", "I@"]),
  whanau: Object.freeze(["f", "AA", "n", "AU"]),
  maori: Object.freeze(["m", "AU", "r", "IY"]),
  aroha: Object.freeze(["AA", "r", "OU", "h", "AA"]),
  pakeha: Object.freeze(["p", "AA", "k", "EH", "h", "AA"]),
  bach: Object.freeze(["b", "AE", "ch"]),
  togs: Object.freeze(["t", "OH", "g", "z"]),
  jandal: Object.freeze(["j", "AE", "n", "d", "AX", "l_dark"]),
  jandals: Object.freeze(["j", "AE", "n", "d", "AX", "l_dark", "z"]),
  dairy: Object.freeze(["d", "I@", "r_en", "IY"]),
  whare: Object.freeze(["f", "AA", "r", "EH"]),
  waka: Object.freeze(["w", "AA", "k", "AA"]),
  haka: Object.freeze(["h", "AA", "k", "AA"]),
});

// WHAT: High-frequency irregular English words and New Zealand / Māori-loan vocabulary mapped to NZE phoneme sequences.
// WHY: Captures non-phonetic high-frequency English spellings and authentic NZE realizations (KIT shift, NEAR-SQUARE merger, L-vocalization, T-flapping).
export const NZE_WORD_EXCEPTION_DICTIONARY = Object.freeze({
  ...nze_function_words_dictionary,
  ...nze_number_words_dictionary,
  ...nze_irregular_words_dictionary,
  ...nze_kiwi_maori_words_dictionary,
});

// WHAT: Frozen NZE 4-letter polygraph, 3-letter trigraph, 2-letter digraph, vowel, and consonant lookup dictionaries.
// WHY: Longest-match grapheme-to-phoneme scanning turns arbitrary out-of-vocabulary English words into NZE phoneme sequences.
export const NZE_POLYGRAPH_DICTIONARY = Object.freeze({
  tion: Object.freeze(["sh", "AX", "n"]),
  sion: Object.freeze(["zh", "AX", "n"]),
  cian: Object.freeze(["sh", "AX", "n"]),
  eigh: Object.freeze(["EI"]),
  ough: Object.freeze(["AO"]),
  augh: Object.freeze(["AO"]),
  ould: Object.freeze(["UH", "d"]),
  ture: Object.freeze(["ch", "AX"]),
  sure: Object.freeze(["zh", "AX"]),
  ious: Object.freeze(["AX", "s"]),
  eous: Object.freeze(["AX", "s"]),
  cial: Object.freeze(["sh", "AX", "l_dark"]),
  tial: Object.freeze(["sh", "AX", "l_dark"]),
  ment: Object.freeze(["m", "AX", "n", "t"]),
  ness: Object.freeze(["n", "AX", "s"]),
  less: Object.freeze(["l", "AX", "s"]),
  able: Object.freeze(["AX", "b", "AX", "l_dark"]),
  ible: Object.freeze(["AX", "b", "AX", "l_dark"]),
});

export const NZE_TRIGRAPH_DICTIONARY = Object.freeze({
  tch: Object.freeze(["ch"]),
  dge: Object.freeze(["j"]),
  igh: Object.freeze(["AI"]),
  eau: Object.freeze(["OU"]),
  sch: Object.freeze(["s", "k"]),
  shr: Object.freeze(["sh", "r_en"]),
  thr: Object.freeze(["th", "r_en"]),
  eer: Object.freeze(["I@"]),
  ear: Object.freeze(["I@"]),
  ere: Object.freeze(["I@"]),
  air: Object.freeze(["I@"]),
  are: Object.freeze(["I@"]),
  oor: Object.freeze(["AO"]),
  oar: Object.freeze(["AO"]),
  ore: Object.freeze(["AO"]),
  our: Object.freeze(["AU", "AX"]),
  ire: Object.freeze(["AI", "AX"]),
  ure: Object.freeze(["y", "UH", "AX"]),
  ing: Object.freeze(["IH", "ng"]),
  all: Object.freeze(["AO", "l_dark"]),
  alk: Object.freeze(["AO", "k"]),
  old: Object.freeze(["OU", "l_dark", "d"]),
  wor: Object.freeze(["w", "ER"]),
  war: Object.freeze(["w", "AO"]),
  que: Object.freeze(["k"]),
  ous: Object.freeze(["AX", "s"]),
  ful: Object.freeze(["f", "UH", "l_dark"]),
  ble: Object.freeze(["b", "AX", "l_dark"]),
  ple: Object.freeze(["p", "AX", "l_dark"]),
  tle: Object.freeze(["t", "AX", "l_dark"]),
  dle: Object.freeze(["d", "AX", "l_dark"]),
  gle: Object.freeze(["g", "AX", "l_dark"]),
  kle: Object.freeze(["k", "AX", "l_dark"]),
});

export const NZE_DIGRAPH_DICTIONARY = Object.freeze({
  sh: Object.freeze(["sh"]),
  ch: Object.freeze(["ch"]),
  zh: Object.freeze(["zh"]),
  th: Object.freeze(["th"]),
  dh: Object.freeze(["dh"]),
  ng: Object.freeze(["ng"]),
  nk: Object.freeze(["ng", "k"]),
  ph: Object.freeze(["f"]),
  wh: Object.freeze(["w"]),
  ck: Object.freeze(["k"]),
  qu: Object.freeze(["k", "w"]),
  kn: Object.freeze(["n"]),
  wr: Object.freeze(["r_en"]),
  gn: Object.freeze(["n"]),
  ar: Object.freeze(["AA"]),
  or: Object.freeze(["AO"]),
  er: Object.freeze(["ER"]),
  ir: Object.freeze(["ER"]),
  ur: Object.freeze(["ER"]),
  ee: Object.freeze(["IY"]),
  ea: Object.freeze(["IY"]),
  ie: Object.freeze(["IY"]),
  oo: Object.freeze(["UW"]),
  ou: Object.freeze(["AU"]),
  ow: Object.freeze(["AU"]),
  au: Object.freeze(["AO"]),
  aw: Object.freeze(["AO"]),
  ai: Object.freeze(["EI"]),
  ay: Object.freeze(["EI"]),
  ei: Object.freeze(["EI"]),
  ey: Object.freeze(["EI"]),
  oi: Object.freeze(["OI"]),
  oy: Object.freeze(["OI"]),
  oa: Object.freeze(["OU"]),
  oe: Object.freeze(["OU"]),
  ew: Object.freeze(["y", "UW"]),
  eu: Object.freeze(["y", "UW"]),
  ue: Object.freeze(["UW"]),
  ui: Object.freeze(["UW"]),
});

export const NZE_VOWEL_DICTIONARY = Object.freeze({
  a: Object.freeze(["AE"]),
  e: Object.freeze(["EH"]),
  i: Object.freeze(["IH"]),
  o: Object.freeze(["OH"]),
  u: Object.freeze(["AH"]),
  y: Object.freeze(["IH"]),
});

export const NZE_LONG_VOWEL_DICTIONARY = Object.freeze({
  a: Object.freeze(["EI"]),
  e: Object.freeze(["IY"]),
  i: Object.freeze(["AI"]),
  o: Object.freeze(["OU"]),
  u: Object.freeze(["UW"]),
});

export const NZE_CONSONANT_DICTIONARY = Object.freeze({
  b: Object.freeze(["b"]),
  c: Object.freeze(["k"]),
  d: Object.freeze(["d"]),
  f: Object.freeze(["f"]),
  g: Object.freeze(["g"]),
  h: Object.freeze(["h"]),
  j: Object.freeze(["j"]),
  k: Object.freeze(["k"]),
  l: Object.freeze(["l"]),
  m: Object.freeze(["m"]),
  n: Object.freeze(["n"]),
  p: Object.freeze(["p"]),
  q: Object.freeze(["k"]),
  r: Object.freeze(["r_en"]),
  s: Object.freeze(["s"]),
  t: Object.freeze(["t"]),
  v: Object.freeze(["v"]),
  w: Object.freeze(["w"]),
  x: Object.freeze(["k", "s"]),
  y: Object.freeze(["y"]),
  z: Object.freeze(["z"]),
});

const nze_r_controlled_grapheme_set = new Set([
  "eer", "ear", "ere", "air", "are", "oor", "oar", "ore", "our", "ire", "ure", "wor", "war",
  "ar", "or", "er", "ir", "ur",
]);
const nze_vowel_phoneme_set = new Set([
  "IY", "IH", "EH", "AE", "AA", "AH", "OH", "AO", "UH", "UW", "ER", "AX",
  "EI", "AI", "OI", "OU", "AU", "I@", "U@",
]);
const nze_voiceless_stop_or_fric_set = new Set(["p", "t", "k", "f", "th", "s", "sh", "ch"]);
const nze_sibilant_set = new Set(["s", "z", "sh", "zh", "ch", "j"]);

// WHAT: Apply NZE intervocalic /t/ flapping ([t] -> [r] tap before unstressed schwa AX).
// WHY: Natural Kiwi English flaps intervocalic /t/ in words like "water", "better", and "butter".
function applyNzeIntervocalicFlap(phoneme_tokens_array) {
  return phoneme_tokens_array.map((phoneme_token, token_index) => {
    if (phoneme_token !== "t" || token_index === 0 || token_index + 1 >= phoneme_tokens_array.length) {
      return phoneme_token;
    }
    const prev_is_vowel = nze_vowel_phoneme_set.has(phoneme_tokens_array[token_index - 1]);
    const next_is_schwa = phoneme_tokens_array[token_index + 1] === "AX";
    return (prev_is_vowel && next_is_schwa) ? "r" : phoneme_token;
  });
}

// WHAT: Convert a single lowercased English word into an immutable NZE phoneme token array.
// WHY: Checks the exception lexicon (and regular inflections) first before running longest-match G2P rules with NZE phonology.
function convertEnglishWordToNzePhonemes(raw_word_text) {
  const cleaned_word = raw_word_text.toLowerCase().replace(/['’]/g, "");
  if (!cleaned_word) return [];
  if (NZE_WORD_EXCEPTION_DICTIONARY[cleaned_word]) {
    return Array.from(NZE_WORD_EXCEPTION_DICTIONARY[cleaned_word]);
  }

  if (cleaned_word.endsWith("ing") && cleaned_word.length > 4) {
    const stem_base = cleaned_word.slice(0, -3);
    const stem_candidate = NZE_WORD_EXCEPTION_DICTIONARY[stem_base]
      || NZE_WORD_EXCEPTION_DICTIONARY[stem_base + "e"]
      || (stem_base.length >= 2 && stem_base[stem_base.length - 1] === stem_base[stem_base.length - 2]
        ? NZE_WORD_EXCEPTION_DICTIONARY[stem_base.slice(0, -1)]
        : null);
    if (stem_candidate) return [...stem_candidate, "IH", "ng"];
  }
  if (cleaned_word.endsWith("ed") && cleaned_word.length > 3) {
    const stem_base = cleaned_word.slice(0, -2);
    const stem_candidate = NZE_WORD_EXCEPTION_DICTIONARY[stem_base]
      || NZE_WORD_EXCEPTION_DICTIONARY[cleaned_word.slice(0, -1)];
    if (stem_candidate) {
      const last_phoneme = stem_candidate[stem_candidate.length - 1];
      if (last_phoneme === "t" || last_phoneme === "d") return [...stem_candidate, "IH", "d"];
      return [...stem_candidate, nze_voiceless_stop_or_fric_set.has(last_phoneme) ? "t" : "d"];
    }
  }
  if (cleaned_word.endsWith("s") && cleaned_word.length > 2 && !cleaned_word.endsWith("ss")) {
    const stem_base = cleaned_word.slice(0, -1);
    const stem_es = cleaned_word.endsWith("es") ? cleaned_word.slice(0, -2) : "";
    const stem_candidate = NZE_WORD_EXCEPTION_DICTIONARY[stem_base] || (stem_es ? NZE_WORD_EXCEPTION_DICTIONARY[stem_es] : null);
    if (stem_candidate) {
      const last_phoneme = stem_candidate[stem_candidate.length - 1];
      if (nze_sibilant_set.has(last_phoneme)) return [...stem_candidate, "IH", "z"];
      return [...stem_candidate, nze_voiceless_stop_or_fric_set.has(last_phoneme) ? "s" : "z"];
    }
  }

  const isVowelLetter = (letter_char) => /[aeiouy]/.test(letter_char || "");
  let collected_phonemes = [];
  let has_emitted_vowel = false;
  let scan_index = 0;

  while (scan_index < cleaned_word.length) {
    const current_letter = cleaned_word[scan_index];
    const remaining_length = cleaned_word.length - scan_index;

    if (remaining_length >= 4) {
      const polygraph_slice = cleaned_word.slice(scan_index, scan_index + 4);
      if (NZE_POLYGRAPH_DICTIONARY[polygraph_slice]) {
        const mapped_tokens = NZE_POLYGRAPH_DICTIONARY[polygraph_slice];
        collected_phonemes = [...collected_phonemes, ...mapped_tokens];
        if (mapped_tokens.some((token) => nze_vowel_phoneme_set.has(token))) has_emitted_vowel = true;
        scan_index += 4;
        continue;
      }
    }

    if (remaining_length >= 3) {
      const trigraph_slice = cleaned_word.slice(scan_index, scan_index + 3);
      const following_char = cleaned_word[scan_index + 3] || "";
      const is_blocked_r_vowel = nze_r_controlled_grapheme_set.has(trigraph_slice) && isVowelLetter(following_char);
      if (NZE_TRIGRAPH_DICTIONARY[trigraph_slice] && !is_blocked_r_vowel) {
        const mapped_tokens = NZE_TRIGRAPH_DICTIONARY[trigraph_slice];
        collected_phonemes = [...collected_phonemes, ...mapped_tokens];
        if (mapped_tokens.some((token) => nze_vowel_phoneme_set.has(token))) has_emitted_vowel = true;
        scan_index += 3;
        continue;
      }
    }

    if (remaining_length === 2 && cleaned_word.length >= 4 && (cleaned_word.endsWith("er") || cleaned_word.endsWith("or") || cleaned_word.endsWith("ar"))) {
      collected_phonemes = [...collected_phonemes, "AX"];
      has_emitted_vowel = true;
      scan_index += 2;
      continue;
    }

    if (remaining_length >= 2) {
      const digraph_slice = cleaned_word.slice(scan_index, scan_index + 2);
      const following_char = cleaned_word[scan_index + 2] || "";
      const is_blocked_r_vowel = nze_r_controlled_grapheme_set.has(digraph_slice) && isVowelLetter(following_char);
      if (NZE_DIGRAPH_DICTIONARY[digraph_slice] && !is_blocked_r_vowel) {
        const mapped_tokens = NZE_DIGRAPH_DICTIONARY[digraph_slice];
        collected_phonemes = [...collected_phonemes, ...mapped_tokens];
        if (mapped_tokens.some((token) => nze_vowel_phoneme_set.has(token))) has_emitted_vowel = true;
        scan_index += 2;
        continue;
      }
    }

    if (remaining_length === 3 && NZE_LONG_VOWEL_DICTIONARY[current_letter] && cleaned_word[scan_index + 2] === "e") {
      const medial_consonant = cleaned_word[scan_index + 1];
      if (!/[aeiouyrwxy]/.test(medial_consonant) && NZE_CONSONANT_DICTIONARY[medial_consonant]) {
        const mapped_consonant = medial_consonant === "c" ? ["s"] : medial_consonant === "g" ? ["j"] : NZE_CONSONANT_DICTIONARY[medial_consonant];
        collected_phonemes = [...collected_phonemes, ...NZE_LONG_VOWEL_DICTIONARY[current_letter], ...mapped_consonant];
        has_emitted_vowel = true;
        scan_index += 3;
        continue;
      }
    }

    if (current_letter === "e" && remaining_length === 1 && has_emitted_vowel) {
      scan_index++;
      continue;
    }

    if ((current_letter === "c" || current_letter === "g") && /[eiy]/.test(cleaned_word[scan_index + 1] || "")) {
      collected_phonemes = [...collected_phonemes, current_letter === "c" ? "s" : "j"];
      scan_index++;
      continue;
    }

    if (current_letter === cleaned_word[scan_index + 1] && !/[aeiouy]/.test(current_letter)) {
      scan_index++;
      continue;
    }

    if (current_letter === "y" && remaining_length === 1) {
      collected_phonemes = [...collected_phonemes, has_emitted_vowel ? "IY" : "AI"];
      has_emitted_vowel = true;
      scan_index++;
      continue;
    }

    if (current_letter === "r") {
      if (isVowelLetter(cleaned_word[scan_index + 1])) {
        collected_phonemes = [...collected_phonemes, "r_en"];
      }
      scan_index++;
      continue;
    }

    if (current_letter === "l") {
      collected_phonemes = [...collected_phonemes, isVowelLetter(cleaned_word[scan_index + 1]) ? "l" : "l_dark"];
      scan_index++;
      continue;
    }

    if (NZE_VOWEL_DICTIONARY[current_letter]) {
      collected_phonemes = [...collected_phonemes, ...NZE_VOWEL_DICTIONARY[current_letter]];
      has_emitted_vowel = true;
      scan_index++;
      continue;
    }

    if (NZE_CONSONANT_DICTIONARY[current_letter]) {
      collected_phonemes = [...collected_phonemes, ...NZE_CONSONANT_DICTIONARY[current_letter]];
    }
    scan_index++;
  }

  return applyNzeIntervocalicFlap(collected_phonemes);
}

// WHAT: Tokenize English text into a flat immutable sequence of NZE phoneme symbols and `"pau"` boundary markers.
// WHY: Provides a deterministic pure-JS G2P front-end for New Zealand English speech synthesis alongside Japanese Romaji/Kana.
export function englishToNzePhonemes(input_text) {
  const raw_input_text = String(input_text || "");
  const token_matches = raw_input_text.match(/[A-Za-z'’]+|[,.;:!?、。，．！？…/|]+/g) || [];
  const raw_stream = token_matches.reduce((accumulated_tokens, token_chunk) => {
    if (/^[A-Za-z'’]+$/.test(token_chunk)) {
      return [...accumulated_tokens, ...convertEnglishWordToNzePhonemes(token_chunk)];
    }
    const last_token = accumulated_tokens[accumulated_tokens.length - 1];
    return (last_token && last_token !== "pau") ? [...accumulated_tokens, "pau"] : accumulated_tokens;
  }, []);

  const trimmed_end = raw_stream[raw_stream.length - 1] === "pau" ? raw_stream.slice(0, -1) : raw_stream;
  return trimmed_end[0] === "pau" ? trimmed_end.slice(1) : trimmed_end;
}

// WHAT: Convert New Zealand English text into a timed sequence of articulatory events compatible with `buildScore`.
// WHY: Expands NZE diphthongs, vocalizes dark-L, groups onset C+V pairs, and emits standalone consonant events for clusters/codas.
export function buildNzeEvents(input_text, rate, pau_s, flatTiming, consonant_duration_dictionary) {
  const raw_phonemes_array = englishToNzePhonemes(input_text);
  const expanded_units_array = raw_phonemes_array.flatMap((phoneme_token) => {
    if (phoneme_token === "pau") return [{ kind: "pau", raw: "pau" }];
    if (phoneme_token === "l_dark") return [{ kind: "V", raw: "l_dark", v: "UH", durScale: 0.68 }];
    if (NZE_DIPHTHONG_DICTIONARY[phoneme_token]) {
      const [onset_vowel, offglide_vowel] = NZE_DIPHTHONG_DICTIONARY[phoneme_token];
      return [
        { kind: "V", raw: phoneme_token, v: onset_vowel, durScale: 0.92 },
        { kind: "V", raw: phoneme_token, v: offglide_vowel, durScale: 0.74 },
      ];
    }
    if (nze_vowel_phoneme_set.has(phoneme_token)) {
      return [{ kind: "V", raw: phoneme_token, v: phoneme_token, durScale: 1.0 }];
    }
    return [{ kind: "C", raw: phoneme_token, c: phoneme_token }];
  });

  const grouped_items_array = expanded_units_array.reduce((accumulator, current_unit, unit_index) => {
    if (accumulator.skip_next) {
      return { ...accumulator, skip_next: false };
    }
    if (current_unit.kind === "pau") {
      return { ...accumulator, items: [...accumulator.items, { kind: "pau", raw: "、", c: "", v: null, pal: false }] };
    }
    if (current_unit.kind === "C") {
      const next_unit = expanded_units_array[unit_index + 1];
      if (next_unit && next_unit.kind === "V") {
        return {
          items: [
            ...accumulator.items,
            {
              kind: "CV",
              raw: current_unit.c + "+" + next_unit.v,
              c: current_unit.c,
              v: next_unit.v,
              durScale: next_unit.durScale,
              pal: false,
            },
          ],
          skip_next: true,
        };
      }
      return {
        ...accumulator,
        items: [...accumulator.items, { kind: "CV", raw: current_unit.c, c: current_unit.c, v: null, durScale: 0.0, pal: false }],
      };
    }
    return {
      ...accumulator,
      items: [...accumulator.items, { kind: "CV", raw: current_unit.v, c: "", v: current_unit.v, durScale: current_unit.durScale, pal: false }],
    };
  }, { items: [], skip_next: false }).items;

  const phrase_lengths_array = new Int32Array(grouped_items_array.length);
  for (let scan_index = 0; scan_index < grouped_items_array.length; ) {
    if (grouped_items_array[scan_index].kind === "pau") { scan_index++; continue; }
    let phrase_end_index = scan_index;
    while (phrase_end_index < grouped_items_array.length && grouped_items_array[phrase_end_index].kind !== "pau") phrase_end_index++;
    for (let fill_index = scan_index; fill_index < phrase_end_index; fill_index++) {
      phrase_lengths_array[fill_index] = phrase_end_index - scan_index;
    }
    scan_index = phrase_end_index;
  }

  const nze_vowel_duration_dictionary = Object.freeze({
    IY: 0.118, AA: 0.128, AO: 0.122, UW: 0.116, ER: 0.122,
    IH: 0.072, EH: 0.084, AE: 0.096, AH: 0.082, OH: 0.086, UH: 0.078, AX: 0.056,
  });

  const pre_silence_sec = 0.42;
  const post_silence_sec = 0.36;
  const timeline_state = grouped_items_array.reduce((state, item, item_index) => {
    const prev_item = grouped_items_array[item_index - 1];
    const next_item = grouped_items_array[item_index + 1];
    const is_phrase_start = !prev_item || prev_item.kind === "pau";
    const is_phrase_end = !next_item || next_item.kind === "pau";
    const is_utterance_end = item_index === grouped_items_array.length - 1;
    const phrase_len = phrase_lengths_array[item_index];
    const current_time_sec = state.current_time_sec;

    if (item.kind === "pau") {
      const pause_duration_sec = pau_s;
      return {
        events_array: [
          ...state.events_array,
          { ...item, a: current_time_sec, cEnd: current_time_sec, e: current_time_sec + pause_duration_sec, pLen: 0, isPhraseStart: false, isPhraseEnd: false, isUttEnd: false },
        ],
        current_time_sec: current_time_sec + pause_duration_sec,
      };
    }

    const consonant_duration_sec = (flatTiming ? (item.c ? 0.068 : 0.0) : (consonant_duration_dictionary[item.c] || 0.0)) * rate;
    const base_vowel_duration = item.v ? (flatTiming ? 0.092 : (nze_vowel_duration_dictionary[item.v] || 0.086) * (item.durScale || 1.0)) : 0.0;
    const vowel_duration_sec = base_vowel_duration * rate * (is_utterance_end ? 1.32 : (is_phrase_end && phrase_len >= 2 ? 1.18 : 1.0));

    return {
      events_array: [
        ...state.events_array,
        {
          ...item,
          a: current_time_sec,
          cEnd: current_time_sec + consonant_duration_sec,
          e: current_time_sec + consonant_duration_sec + vowel_duration_sec,
          pLen: phrase_len,
          devoiced: false,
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

// WHAT: Generate a smooth English F0 intonation contour in Hz for New Zealand English speech.
// WHY: Replaces Tokyo mora pitch-accent drops with natural English stress peaks, declination, and statement-fall / question-rise tails.
export function buildNzeF0Contour(events, frame_count, base_hz, is_question) {
  const vocalic_events = events.filter((event_item) => event_item.kind !== "pau" && event_item.v !== null);
  if (!vocalic_events.length) return new Array(frame_count).fill(base_hz);

  const initial_time_sec = vocalic_events[0].a;
  const keyframe_pairs = vocalic_events.flatMap((event_item, event_idx) => {
    const is_last_vowel = event_idx === vocalic_events.length - 1;
    const is_prominent = event_item.isPhraseStart || (event_item.v !== "AX" && event_idx % 2 === 0);
    const declination_st = -1.2 * (event_item.a - initial_time_sec);
    const start_st = (event_idx === 0 ? -1.0 : (is_prominent ? 1.5 : -0.4)) + declination_st;
    const end_st = is_last_vowel
      ? (declination_st + (is_question ? 4.8 : -2.8))
      : ((is_prominent ? 0.9 : -0.6) + declination_st);
    return [
      { time_sec: event_item.cEnd > event_item.a ? event_item.cEnd : event_item.a, value_st: start_st },
      { time_sec: event_item.e, value_st: end_st },
    ];
  });

  const frame_period_sec = frame_period_ms / 1000.0;
  const raw_semitones = new Array(frame_count);
  let keyframe_cursor = 0;
  for (let frame_idx = 0; frame_idx < frame_count; frame_idx++) {
    const frame_time_sec = frame_idx * frame_period_sec;
    if (frame_time_sec <= keyframe_pairs[0].time_sec) {
      raw_semitones[frame_idx] = keyframe_pairs[0].value_st;
      continue;
    }
    if (frame_time_sec >= keyframe_pairs[keyframe_pairs.length - 1].time_sec) {
      raw_semitones[frame_idx] = keyframe_pairs[keyframe_pairs.length - 1].value_st;
      continue;
    }
    while (keyframe_cursor + 1 < keyframe_pairs.length && keyframe_pairs[keyframe_cursor + 1].time_sec < frame_time_sec) {
      keyframe_cursor++;
    }
    const left_pair = keyframe_pairs[keyframe_cursor];
    const right_pair = keyframe_pairs[Math.min(keyframe_pairs.length - 1, keyframe_cursor + 1)];
    const interp_weight = right_pair.time_sec <= left_pair.time_sec
      ? 0.0
      : (frame_time_sec - left_pair.time_sec) / (right_pair.time_sec - left_pair.time_sec);
    raw_semitones[frame_idx] = left_pair.value_st + interp_weight * (right_pair.value_st - left_pair.value_st);
  }

  const smoothed_semitones = smoothTri(raw_semitones, 8);
  return smoothed_semitones.map((semitone_offset) => base_hz * Math.pow(2.0, semitone_offset / 12.0));
}
