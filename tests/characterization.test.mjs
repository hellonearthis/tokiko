#!/usr/bin/env node
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  romajiToKata,
  toKata,
  annotate,
  buildVowelArea,
  englishToNzePhonemes,
  synthKuda,
} from "../kuda.mjs";

// WHAT: Compute a SHA-256 hex digest from a binary buffer or typed array.
// WHY: Pinning exact bit-for-bit WAV and geometry outputs ensures refactoring never alters DSP behavior.
function computeBufferSha256Hex(binary_buffer) {
  return crypto.createHash("sha256").update(binary_buffer).digest("hex");
}

// WHAT: Compute a SHA-256 hex digest from a numeric Float64Array view.
// WHY: Exact IEEE-754 float hashing catches any subtle rounding or formula drift in vocal-tract area profiles.
function computeFloat64Sha256Hex(numeric_array) {
  const float64_view = new Float64Array(numeric_array);
  return computeBufferSha256Hex(Buffer.from(float64_view.buffer));
}

// WHAT: Verify Romaji and Hiragana normalization into Katakana moras.
// WHY: Downstream phrase segmentation, accent placement, and phoneme lookup depend on identical Katakana tokens.
function testRomajiAndKanaNormalization() {
  const normalization_cases_array = [
    {
      input_text: "konnichiwa, sekai! JavaScript de shabette ma-su!",
      expected_romaji: "コンニチワ, セカイ! ジャヴァスクリプト デ シャベッテ マース!",
      expected_katakana: "コンニチワ, セカイ! ジャヴァスクリプト デ シャベッテ マース!",
    },
    {
      input_text: "ohayō",
      expected_romaji: "オハヨー",
      expected_katakana: "オハヨー",
    },
    {
      input_text: "shijuho'o-sho-o, ge'tto/su'zzo!",
      expected_romaji: "シジュホ'オーショーオ, ゲ'ット/ス'ッゾ!",
      expected_katakana: "シジュホ'オーショーオ, ゲ'ット/ス'ッゾ!",
    },
  ];

  for (const normalization_case of normalization_cases_array) {
    assert.equal(romajiToKata(normalization_case.input_text), normalization_case.expected_romaji);
    assert.equal(toKata(normalization_case.input_text), normalization_case.expected_katakana);
  }
}

// WHAT: Verify pitch-accent, question-flag, and phrase-boundary annotation output.
// WHY: Preserves exact F0 contour phrase indexing across refactor passes.
function testAccentPhraseAnnotation() {
  assert.deepEqual(annotate("しじゅほ'ーしょー、げ'っと/す'っぞ！"), [
    "シジュホーショー、ゲットスッゾ",
    [
      [0, 6, 3, 0],
      [6, 3, 1, 0],
      [9, 3, 1, 0],
    ],
  ]);
  assert.deepEqual(annotate("だいじょうぶ?"), [
    "ダイジョウブ",
    [[0, 5, null, 1]],
  ]);
  assert.deepEqual(annotate("0から#テスト/はな"), [
    "カラテストハナ",
    [
      [0, 5, 0, 0],
      [5, 2, null, 0],
    ],
  ]);
}

// WHAT: Verify cross-sectional vocal tract area vectors for all five Japanese vowels.
// WHY: Guards the anatomical area equations against accidental numerical changes.
function testVowelAreaProfiles() {
  const expected_vowel_hash_dictionary = {
    a: "a4260317bec9af357314f94552b6848a773f626943838b2af24285db14f7893c",
    i: "7fcd3a170f0b9a1ebb9b682688fdb8e833a56481671d4b9c36316e7f1360ba36",
    u: "cb378b76a793d95118cf25469f450f9d7790d8ee58cf0ddbcf188a8680a83242",
    e: "843f41befb8c26365fe7ba0283c329704ab1eb853838b076e3e225603f3d60d6",
    o: "2ad1a7caf27776a3ccc3bfe9d58692b4bf81bd9f89cf6623ca47f84065e01355",
  };

  for (const [vowel_symbol, expected_sha256] of Object.entries(expected_vowel_hash_dictionary)) {
    const computed_area_profile = buildVowelArea(vowel_symbol, 0.54);
    assert.equal(computeFloat64Sha256Hex(computed_area_profile), expected_sha256);
  }
}

// WHAT: Verify bit-exact WAV output across presets, sample rates, accents, questions, and flat pitch.
// WHY: Guarantees the end-to-end Kelly-Lochbaum waveguide and post-processing remain identical.
function testGoldenWavSynthesis() {
  const golden_synthesis_cases_array = [
    {
      label: "kawaii_24k",
      text: "watashi, nihongo, chotto shaberemasu",
      options: {},
      expected_byte_length: 182924,
      expected_sample_rate: 24000,
      expected_sha256: "21a01426ef20a7fc72e744e2bb4ad9c5699e13731232dc71a58fdd1fc918fa17",
    },
    {
      label: "amae_44k",
      text: "ohayou, kyou wa, ii tenki da ne",
      options: { preset: "amae", srOut: 44100 },
      expected_byte_length: 363868,
      expected_sample_rate: 44100,
      expected_sha256: "bfa15277c68e9c083af5103c86059bb76446bd8466ebae2091e323a1b8cc37fd",
    },
    {
      label: "genki_accent",
      text: "しじゅほ'ーしょー、げ'っと/す'っぞ！",
      options: { preset: "genki" },
      expected_byte_length: 132524,
      expected_sample_rate: 24000,
      expected_sha256: "3ccd110838017b65cff317a5dd8acdebd6dab83bcd5549ce40800a45b3b2c754",
    },
    {
      label: "question",
      text: "daijoubu?",
      options: {},
      expected_byte_length: 70844,
      expected_sample_rate: 24000,
      expected_sha256: "d245ca5a5c618628ccdeaa3c632b5dd7b34cdadabe7c4fe5b9545c7ad920ade8",
    },
    {
      label: "flat_hz",
      text: "konnichiwa",
      options: { flatHz: 300 },
      expected_byte_length: 74924,
      expected_sample_rate: 24000,
      expected_sha256: "efd0df2c5e6ea4de2db0a7305323ce6e23d3d3dc3bd6dc2b1383f7ca7e75643b",
    },
  ];

  for (const synthesis_case of golden_synthesis_cases_array) {
    const synthesis_result = synthKuda(synthesis_case.text, synthesis_case.options);
    assert.equal(synthesis_result.sr, synthesis_case.expected_sample_rate, synthesis_case.label);
    assert.equal(synthesis_result.wav.byteLength, synthesis_case.expected_byte_length, synthesis_case.label);
    assert.equal(
      computeBufferSha256Hex(synthesis_result.wav),
      synthesis_case.expected_sha256,
      synthesis_case.label
    );
  }
}

// WHAT: Verify New Zealand English G2P dictionaries, vocal-tract vowel profiles, and deterministic WAV synthesis.
// WHY: Ensures the NZE front-end and dual-language synthesis path remain accurate, finite, and deterministic without altering Japanese outputs.
function testNewZealandEnglishPhoneticsAndSynthesis() {
  const fish_chips_phonemes = englishToNzePhonemes("Fish and chips, six pen!");
  assert.ok(fish_chips_phonemes.includes("IH"), "KIT vowel in fish/chips/six uses centralized IH");
  assert.ok(fish_chips_phonemes.includes("EH"), "DRESS vowel in pen uses raised EH");
  assert.ok(fish_chips_phonemes.includes("AE"), "TRAP vowel in and uses raised AE");
  assert.ok(fish_chips_phonemes.includes("pau"), "comma punctuation emits pause marker");

  assert.deepEqual(englishToNzePhonemes("beer"), englishToNzePhonemes("bear"), "NEAR-SQUARE merger beer === bear");
  assert.deepEqual(englishToNzePhonemes("here"), englishToNzePhonemes("hair"), "NEAR-SQUARE merger here === hair");
  assert.deepEqual(englishToNzePhonemes("car"), ["k", "AA"], "non-rhotic car drops coda r");
  assert.deepEqual(englishToNzePhonemes("where"), ["w", "I@"], "wine-whine merger + NEAR-SQUARE on where");
  assert.ok(englishToNzePhonemes("milk").includes("l_dark"), "coda L-vocalization on milk");
  assert.ok(englishToNzePhonemes("think").includes("th"), "voiceless dental fricative on think");
  assert.ok(englishToNzePhonemes("this").includes("dh"), "voiced dental fricative on this");
  assert.ok(englishToNzePhonemes("voice").includes("v"), "labiodental voiced fricative on voice");
  assert.ok(englishToNzePhonemes("sing").includes("ng"), "velar nasal on sing");

  const nze_vowels = ["IY", "IH", "EH", "AE", "AA", "AH", "OH", "AO", "UH", "UW", "ER", "AX"];
  const profile_hashes = new Set();
  for (const vowel_symbol of nze_vowels) {
    const area_profile = buildVowelArea(vowel_symbol, 0.54);
    assert.equal(area_profile.length, 31, `${vowel_symbol} area length`);
    for (let section_index = 0; section_index < area_profile.length; section_index++) {
      assert.ok(Number.isFinite(area_profile[section_index]) && area_profile[section_index] >= 0.22, `${vowel_symbol} valid area`);
    }
    profile_hashes.add(computeFloat64Sha256Hex(area_profile));
  }
  assert.ok(profile_hashes.size >= 11, "NZE vowel profiles are acoustically distinct");

  const first_nze_run = synthKuda("Kia ora! Fish and chips, sweet as mate!", { lang: "en-nz" });
  const second_nze_run = synthKuda("Kia ora! Fish and chips, sweet as mate!", { lang: "en-nz" });
  assert.equal(first_nze_run.sr, 24000);
  assert.ok(first_nze_run.wav.byteLength > 44, "NZE WAV has audio payload");
  assert.equal(
    computeBufferSha256Hex(first_nze_run.wav),
    computeBufferSha256Hex(second_nze_run.wav),
    "NZE synthesis is deterministic for identical seed"
  );
  let sq_sum = 0;
  for (let sample_index = 0; sample_index < first_nze_run.samples.length; sample_index++) {
    const sample_value = first_nze_run.samples[sample_index];
    assert.ok(Number.isFinite(sample_value), "NZE PCM sample is finite");
    sq_sum += sample_value * sample_value;
  }
  const rms_amplitude = Math.sqrt(sq_sum / first_nze_run.samples.length);
  assert.ok(rms_amplitude > 0.01, `NZE output RMS (${rms_amplitude.toFixed(4)}) must be non-silent`);
}

testRomajiAndKanaNormalization();
testAccentPhraseAnnotation();
testVowelAreaProfiles();
testGoldenWavSynthesis();
testNewZealandEnglishPhoneticsAndSynthesis();
console.log("characterization.test.mjs: all 6 suites passed");
