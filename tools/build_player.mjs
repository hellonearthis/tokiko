#!/usr/bin/env node
// tools/build_player.mjs — Builds square X Player Card (player.html) & share page (index.html) from ../kuda.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CURRENT_SCRIPT_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT_DIRECTORY = path.resolve(CURRENT_SCRIPT_DIRECTORY, "..");

const PLAYER_VERSION = "v0.1.3";
const PLAYER_REVISION = "v0.1.3";
const VERSION_RELEASE_NOTE = "New Zealand English (en-nz) + Japanese dual-language vocal tract synthesis + JA/EN-NZ toggle";
const GITHUB_PAGES_BASE_URL = "https://hellonearthis.github.io/tokiko";
const GITHUB_REPOSITORY_URL = "https://github.com/hellonearthis/tokiko/tree/feat/nze-modular-pure-js";
const ENGINE_MODULE_FILES_ARRAY = Object.freeze([
  "vocal_tract_geometry.mjs",
  "japanese_phonology.mjs",
  "nze_phonology.mjs",
  "articulatory_score.mjs",
  "kuda.mjs",
]);

// WHAT: Parse CLI arguments for `build_player.mjs` according to the 4-bucket agent failure contract.
// WHY: Separates usage errors (exit 3) from filesystem precondition errors (exit 2) and supports `--json` output.
function parseBuildCliArguments(cli_arguments_array) {
  const json_mode_enabled = cli_arguments_array.includes("--json");
  let show_help = false;
  let output_directory_argument = null;
  let parse_error = null;

  for (let arg_index = 0; arg_index < cli_arguments_array.length; arg_index++) {
    const arg_token = cli_arguments_array[arg_index];
    if (arg_token === "--json") continue;
    if (arg_token === "-h" || arg_token === "--help") {
      show_help = true;
      break;
    }
    if (arg_token === "-o" || arg_token === "--out") {
      if (arg_index + 1 >= cli_arguments_array.length || !cli_arguments_array[arg_index + 1]) {
        parse_error = `Missing output directory after ${arg_token}`;
        break;
      }
      output_directory_argument = cli_arguments_array[++arg_index];
    } else if (arg_token.startsWith("-")) {
      parse_error = `Unknown CLI flag: ${arg_token}`;
      break;
    } else if (output_directory_argument === null) {
      output_directory_argument = arg_token;
    } else {
      parse_error = `Unexpected extra positional argument: ${arg_token}`;
      break;
    }
  }

  return {
    json_mode_enabled,
    show_help,
    output_directory: output_directory_argument
      ? path.resolve(output_directory_argument)
      : REPOSITORY_ROOT_DIRECTORY,
    parse_error,
  };
}

// WHAT: Strip Node-only CLI entrypoints, local ESM imports/re-exports, `export` keywords, and full-line comments from engine modules.
// WHY: Allows the self-contained player card to inline all 5 acyclic ESM modules inside one browser IIFE without external requests.
function buildCompactEmbeddedEngineSource(module_sources_array) {
  return module_sources_array
    .map((raw_module_source) => {
      const normalized_lf_source = raw_module_source.replace(/\r\n/g, "\n");
      const browser_ready_source = normalized_lf_source
        .replace(/^#!.*\n/, "")
        .replace(/\n\/\/ CLI entrypoint[\s\S]*$/, "")
        .replace(/^import\s+[\s\S]*?from\s+["']\.\/[^"']+["'];?\s*$/gm, "")
        .replace(/^export\s+\{[\s\S]*?\}\s+from\s+["']\.\/[^"']+["'];?\s*$/gm, "")
        .replace(/^export\s+(const|function)\s+/gm, "$1 ");

      return browser_ready_source
        .split("\n")
        .map((source_line) => source_line.replace(/\s+$/, ""))
        .filter((source_line) => {
          const trimmed_line = source_line.trim();
          return trimmed_line !== "" && !trimmed_line.startsWith("//");
        })
        .join("\n");
    })
    .join("\n");
}

// WHAT: Render the self-contained interactive 480x480 square player HTML document.
// WHY: Pure template function isolates HTML/CSS/JS assembly from disk I/O.
function renderSquarePlayerHtml(compact_engine_source, engine_size_kb) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta name="robots" content="noindex">
<link rel="canonical" href="${GITHUB_PAGES_BASE_URL}/">
<title>tokiko / KUDA ${PLAYER_VERSION} — Virtual Vocal Organ Player</title>
<style>
  :root {
    --bg: #0c0f12;
    --surface: #141920;
    --raised: #1b222c;
    --border: #252e3a;
    --border-hi: #344152;
    --text: #f2ede4;
    --muted: #8f9ba8;
    --dim: #657180;
    --accent: #e85d3f;
    --accent-hi: #f27256;
    --brass: #d99b38;
    --teal: #2ca58d;
    --teal-dim: rgba(44, 165, 141, 0.16);
    --brass-dim: rgba(217, 155, 56, 0.16);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12.5px;
    line-height: 1.35;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  .card {
    width: 100%;
    height: 100%;
    max-width: 520px;
    margin: 0 auto;
    padding: 10px 11px 8px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .topbar {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .topbar h1 {
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: var(--text);
  }
  .topbar .tag {
    font-size: 11px;
    font-weight: 600;
    color: var(--brass);
    white-space: nowrap;
    margin-right: auto;
  }
  .stat-chip {
    padding: 2px 7px;
    border-radius: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    font-size: 10.5px;
  }
  .gh-link {
    color: var(--teal);
    text-decoration: none;
    font-weight: 700;
    font-size: 10.5px;
    padding: 2px 6px;
    border-radius: 5px;
    border: 1px solid rgba(44, 165, 141, 0.35);
    transition: background 0.12s;
  }
  .gh-link:hover { background: var(--teal-dim); }

  .input-row {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }
  .kana-input {
    flex: 1 1 auto;
    min-width: 0;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 7px 9px;
    font-size: 13px;
    font-family: inherit;
    outline: none;
    transition: border-color 0.14s;
  }
  .kana-input:focus { border-color: var(--teal); }
  .play-btn {
    flex: 0 0 auto;
    background: var(--accent);
    color: #fffaf5;
    border: none;
    border-radius: 7px;
    padding: 0 13px;
    font-size: 12.5px;
    font-weight: 800;
    font-family: inherit;
    letter-spacing: 0.02em;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    white-space: nowrap;
    transition: background 0.12s;
  }
  .play-btn:hover { background: var(--accent-hi); }
  .play-btn.playing {
    background: var(--teal);
    color: #061511;
  }

  .samples {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
    flex-shrink: 0;
  }
  .sample-btn {
    background: var(--surface);
    color: var(--muted);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 4px 5px;
    font-size: 11px;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 0.12s, border-color 0.12s, background 0.12s;
  }
  .sample-btn:hover { color: var(--text); border-color: var(--border-hi); }
  .sample-btn.active {
    color: var(--text);
    background: var(--raised);
    border-color: var(--brass);
  }

  .scope-box {
    position: relative;
    flex: 1 1 140px;
    min-height: 124px;
    background: #080b0e;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
  }
  #scope {
    width: 100%;
    height: 100%;
    display: block;
    cursor: pointer;
  }
  .scope-hud {
    position: absolute;
    top: 5px;
    left: 8px;
    right: 8px;
    display: flex;
    justify-content: space-between;
    pointer-events: none;
    font-size: 10px;
    color: var(--muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
  }
  .autoplay-pill {
    position: absolute;
    left: 50%;
    bottom: 9px;
    transform: translateX(-50%);
    background: rgba(232, 93, 63, 0.92);
    color: #fffaf5;
    border: 1px solid rgba(255, 250, 245, 0.25);
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.02em;
    pointer-events: none;
    white-space: nowrap;
  }
  .autoplay-pill[hidden] { display: none; }

  .controls-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-shrink: 0;
  }
  .presets {
    display: flex;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 2px;
    gap: 2px;
  }
  .preset-btn {
    background: transparent;
    color: var(--muted);
    border: none;
    border-radius: 4px;
    padding: 4px 9px;
    font-size: 11px;
    font-weight: 700;
    font-family: inherit;
    cursor: pointer;
    transition: background 0.12s, color 0.12s;
  }
  .preset-btn:hover { color: var(--text); }
  .preset-btn.active {
    background: var(--raised);
    color: var(--brass);
  }
  .mini-btn {
    background: var(--surface);
    color: var(--muted);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 11px;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
    transition: color 0.12s, border-color 0.12s;
  }
  .mini-btn:hover { color: var(--text); border-color: var(--border-hi); }

  .knobs {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 7px 9px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    flex-shrink: 0;
  }
  .knob {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .knob-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 10.5px;
    gap: 4px;
  }
  .knob-head span { color: var(--muted); }
  .knob-head strong {
    color: var(--text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }
  input[type="range"] {
    width: 100%;
    height: 4px;
    accent-color: var(--brass);
    cursor: pointer;
  }

  .ver-foot {
    flex-shrink: 0;
    padding-top: 6px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .ver-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 10px;
    color: var(--dim);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
  }
  .ver-badge {
    color: var(--brass);
    font-weight: 700;
    background: var(--brass-dim);
    padding: 0 5px;
    border-radius: 4px;
  }
  .ver-note {
    font-size: 10px;
    color: var(--dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
</head>
<body>
<div class="card">
  <header class="topbar">
    <h1>tokiko</h1>
    <span class="tag">KUDA · Virtual Vocal Organ</span>
    <span class="stat-chip">${engine_size_kb}KB · 0B</span>
    <button id="saveBtn" class="mini-btn" type="button" title="Download synthesized WAV">Save WAV</button>
    <a class="gh-link" href="${GITHUB_REPOSITORY_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
  </header>

  <div class="input-row">
    <input id="kanaInput" class="kana-input" type="text" value="JavaScript de, shabette ma-su!" placeholder="Kana / Romaji OK (e.g. konnichiwa!)" spellcheck="false" aria-label="Input text (Hiragana, Katakana, or Romaji)">
    <button id="playBtn" class="play-btn" type="button">Speak</button>
  </div>

  <div class="samples">
    <button class="sample-btn active" type="button" data-text="JavaScript de, shabette ma-su!">Speaking in JS!</button>
    <button class="sample-btn" type="button" data-text="daijoubu, kitto, umaku, iku yo">It's Okay</button>
    <button class="sample-btn" type="button" data-text="arigatou, sugoku, ureshikatta yo">Thank You</button>
    <button class="sample-btn" type="button" data-text="konbanwa, otsukaresama, yukkuri, yasunde ne">Good Evening</button>
  </div>

  <div class="scope-box">
    <canvas id="scope"></canvas>
    <div class="scope-hud">
      <span id="tractHud">Vocal Tract M=31+23+10+3</span>
      <span id="waveHud">Waveform / FFT 0–6kHz</span>
    </div>
    <div id="autoPill" class="autoplay-pill" hidden>Tap to speak</div>
  </div>

  <div class="controls-bar">
    <div class="presets" role="group" aria-label="Language">
      <button class="preset-btn lang-btn active" type="button" data-lang="ja">JA</button>
      <button class="preset-btn lang-btn" type="button" data-lang="en-nz">EN-NZ</button>
    </div>
    <div class="presets" role="group" aria-label="Voice preset">
      <button class="preset-btn active" type="button" data-preset="kawaii">kawaii</button>
      <button class="preset-btn" type="button" data-preset="amae">amae</button>
      <button class="preset-btn" type="button" data-preset="genki">genki</button>
    </div>
    <button id="seedBtn" class="mini-btn" type="button" title="Cycle RNG seed">seed 2024</button>
  </div>

  <div class="knobs">
    <label class="knob">
      <div class="knob-head"><span>Pitch</span><strong id="hzVal">296Hz</strong></div>
      <input id="slHz" type="range" min="140" max="440" step="2" value="296">
    </label>
    <label class="knob">
      <div class="knob-head"><span>Breathiness</span><strong id="breathVal">30%</strong></div>
      <input id="slBreath" type="range" min="0" max="100" step="1" value="30" aria-label="Breathiness (0% modal to 100% whisper)">
    </label>
    <label class="knob">
      <div class="knob-head"><span>Speed</span><strong id="rateVal">1.00x</strong></div>
      <input id="slRate" type="range" min="-1.00" max="1.00" step="0.01" value="0.00" aria-label="Speech rate (0.5x to 2.0x)">
    </label>
  </div>

  <footer class="ver-foot">
    <div class="ver-top">
      <div><span class="ver-badge">${PLAYER_VERSION}</span> <span>Pure JS 4-Branch Kelly-Lochbaum Waveguide</span></div>
      <span id="synthStat">Idle · 24kHz</span>
    </div>
    <div class="ver-note" title="${VERSION_RELEASE_NOTE}">Changes: ${VERSION_RELEASE_NOTE}</div>
  </footer>
</div>

<script>
(() => {
"use strict";
${compact_engine_source}

// WHAT: Immutable preset defaults and initial UI state for the interactive player shell.
// WHY: Centralizes all UI state transitions in a single pure reducer rather than scattered mutable globals.
const BREATH_PRESET_PERCENT_DICTIONARY = Object.freeze({ kawaii: 30, amae: 42, genki: 26 });
const SAMPLES_BY_LANG_DICTIONARY = Object.freeze({
  ja: Object.freeze([
    Object.freeze({ label: "Speaking in JS!", text: "JavaScript de, shabette ma-su!" }),
    Object.freeze({ label: "It's Okay", text: "daijoubu, kitto, umaku, iku yo" }),
    Object.freeze({ label: "Thank You", text: "arigatou, sugoku, ureshikatta yo" }),
    Object.freeze({ label: "Good Evening", text: "konbanwa, otsukaresama, yukkuri, yasunde ne" }),
  ]),
  "en-nz": Object.freeze([
    Object.freeze({ label: "Kia ora!", text: "Kia ora! Welcome to New Zealand" }),
    Object.freeze({ label: "Fish & Chips", text: "Fish and chips, six or seven" }),
    Object.freeze({ label: "Near/Square", text: "Beer and bear sound the same here" }),
    Object.freeze({ label: "Sweet as!", text: "Sweet as, mate! JavaScript speaks Kiwi" }),
  ]),
});
const INITIAL_PLAYER_STATE = Object.freeze({
  current_lang: "ja",
  current_preset: "kawaii",
  current_seed: 2024,
  audio_ctx: null,
  analyser_node: null,
  live_frequency_bins: new Float32Array(1024),
  active_source_node: null,
  animation_frame_id: 0,
  playback_started_at: 0,
  playback_duration_sec: 0,
  cached_synthesis_key: "",
  cached_synthesis_bundle: null,
  autoplay_completed: false,
  awaiting_audio_unlock: false,
});

// WHAT: Pure state transition function for player UI updates.
// WHY: Keeps state progression explicit and deterministic inside the imperative DOM shell.
function reducePlayerState(previous_state, state_action) {
  switch (state_action.type) {
    case "SET_LANG":
      return { ...previous_state, current_lang: state_action.lang_code };
    case "SET_PRESET":
      return { ...previous_state, current_preset: state_action.preset_name };
    case "CYCLE_SEED":
      return { ...previous_state, current_seed: previous_state.current_seed >= 2039 ? 2024 : previous_state.current_seed + 1 };
    case "SET_AUDIO_GRAPH":
      return { ...previous_state, audio_ctx: state_action.audio_ctx, analyser_node: state_action.analyser_node };
    case "SET_PLAYBACK":
      return {
        ...previous_state,
        active_source_node: state_action.active_source_node,
        playback_started_at: state_action.playback_started_at,
        playback_duration_sec: state_action.playback_duration_sec,
      };
    case "SET_PLAYBACK_START":
      return { ...previous_state, playback_started_at: state_action.playback_started_at };
    case "SET_ANIMATION_FRAME":
      return { ...previous_state, animation_frame_id: state_action.animation_frame_id };
    case "SET_CACHE":
      return { ...previous_state, cached_synthesis_key: state_action.cached_synthesis_key, cached_synthesis_bundle: state_action.cached_synthesis_bundle };
    case "SET_AUTOPLAY_UNLOCK":
      return { ...previous_state, awaiting_audio_unlock: state_action.awaiting_audio_unlock };
    case "MARK_AUTOPLAY_DONE":
      return { ...previous_state, autoplay_completed: true, awaiting_audio_unlock: false };
    default:
      return previous_state;
  }
}

// WHAT: Convert exponential slider position [-1, 1] into linear playback speed [0.5x, 2.0x].
// WHY: Logarithmic scaling centers 1.00x naturally at slider midpoint 0.00.
function computePlaybackSpeed(slider_exponent_value) {
  return Math.pow(2, Number(slider_exponent_value));
}

// WHAT: Convert playback speed into KUDA duration multiplier, snapping to the preset default rate when close.
// WHY: Preserves exact preset pacing when the user selects a preset without manually dragging the speed slider.
function computeDurationRate(slider_exponent_value, preset_name) {
  const playback_speed = computePlaybackSpeed(slider_exponent_value);
  const preset_config = KUDA_PRESETS[preset_name];
  if (preset_config && Math.abs(playback_speed - (1.0 / preset_config.rate)) < 0.012) return preset_config.rate;
  return 1.0 / playback_speed;
}

// WHAT: Map breathiness slider percentage [0..100] to Fant-LF Rd, aspiration gain, and Bernoulli slope.
// WHY: Interpolates continuously from pressed modal voice (0%) through preset baseline to full whisper (100%).
function computeBreathOptions(breath_percent, preset_name) {
  const preset_config = KUDA_PRESETS[preset_name] || KUDA_PRESETS.kawaii;
  const default_percent = BREATH_PRESET_PERCENT_DICTIONARY[preset_name] ?? 30;
  if (Math.round(breath_percent) === default_percent) {
    return { rd_base: preset_config.rd_base, rd_tail: preset_config.rd_tail, asp: preset_config.asp, aspMid: preset_config.aspMid };
  }
  const normalized_breath = Math.max(0, Math.min(1, breath_percent / 100));
  if (normalized_breath <= 0.30) {
    const subrange_progress = normalized_breath / 0.30;
    return {
      rd_base: 0.80 + (1.40 - 0.80) * subrange_progress,
      rd_tail: 1.25 + (2.14 - 1.25) * subrange_progress,
      asp:     0.005 + (0.044 - 0.005) * subrange_progress,
      aspMid:  0.020 + (0.178 - 0.020) * subrange_progress,
      bernS:   4.60 + (3.58 - 4.60) * subrange_progress,
    };
  }
  const subrange_progress = (normalized_breath - 0.30) / 0.70;
  const quadratic_curve = 0.4 * subrange_progress + 0.6 * subrange_progress * subrange_progress;
  return {
    rd_base: 1.40 + (2.90 - 1.40) * subrange_progress,
    rd_tail: 2.14 + (3.60 - 2.14) * subrange_progress,
    asp:     0.044 + (0.280 - 0.044) * quadratic_curve,
    aspMid:  0.178 + (1.050 - 0.178) * quadratic_curve,
    bernS:   3.58 + (2.00 - 3.58) * subrange_progress,
  };
}

// WHAT: Trim leading and trailing silence from synthesized PCM samples while retaining a 40ms comfort pad.
// WHY: Ensures snappy playback response and full-width waveform display inside the compact scope canvas.
function findActiveAudioSpan(pcm_samples, sample_rate_hz) {
  let trim_start_index = 0;
  let trim_end_index = pcm_samples.length - 1;
  while (trim_start_index < trim_end_index && Math.abs(pcm_samples[trim_start_index]) < 0.004) trim_start_index++;
  while (trim_end_index > trim_start_index && Math.abs(pcm_samples[trim_end_index]) < 0.004) trim_end_index--;
  const padding_samples = Math.round(sample_rate_hz * 0.04);
  const padded_start_index = Math.max(0, trim_start_index - padding_samples);
  const padded_end_index = Math.min(pcm_samples.length, trim_end_index + padding_samples);
  return {
    padded_start_index,
    trimmed_samples: pcm_samples.subarray(padded_start_index, padded_end_index),
  };
}

// --- Imperative DOM Shell ---
const input_element = document.getElementById("kanaInput");
const play_button_element = document.getElementById("playBtn");
const scope_canvas_element = document.getElementById("scope");
const tract_hud_element = document.getElementById("tractHud");
const wave_hud_element = document.getElementById("waveHud");
const autoplay_pill_element = document.getElementById("autoPill");
const synth_status_element = document.getElementById("synthStat");
const seed_button_element = document.getElementById("seedBtn");
const save_button_element = document.getElementById("saveBtn");
const pitch_slider_element = document.getElementById("slHz");
const breath_slider_element = document.getElementById("slBreath");
const rate_slider_element = document.getElementById("slRate");
const pitch_value_element = document.getElementById("hzVal");
const breath_value_element = document.getElementById("breathVal");
const rate_value_element = document.getElementById("rateVal");
const sample_button_elements = Array.from(document.querySelectorAll(".sample-btn"));
const lang_button_elements = Array.from(document.querySelectorAll(".lang-btn"));
const preset_button_elements = Array.from(document.querySelectorAll(".preset-btn[data-preset]"));

let player_state = INITIAL_PLAYER_STATE;

// WHAT: Dispatch a state transition action through the pure player reducer.
// WHY: Centralizing all player state updates prevents scattered ad-hoc mutations across DOM event handlers.
function dispatchPlayerAction(state_action) {
  player_state = reducePlayerState(player_state, state_action);
}

// WHAT: Collect current UI slider values and active preset into a synthesis options object.
// WHY: Ensures synthesis and cache-key computation always read a single consistent snapshot of the controls.
function buildCurrentSynthesisOptions() {
  const breath_options = computeBreathOptions(Number(breath_slider_element.value), player_state.current_preset);
  return {
    lang: player_state.current_lang,
    preset: player_state.current_preset,
    hz: Number(pitch_slider_element.value),
    rate: computeDurationRate(rate_slider_element.value, player_state.current_preset),
    seed: player_state.current_seed,
    srOut: 24000,
    ...breath_options,
  };
}

// WHAT: Sync the numeric readout labels next to the pitch, breath, and speed sliders.
// WHY: Keeps displayed units (Hz, %, x) aligned with slider positions without triggering audio synthesis.
function updateKnobDisplayText() {
  pitch_value_element.textContent = Math.round(Number(pitch_slider_element.value)) + "Hz";
  breath_value_element.textContent = Math.round(Number(breath_slider_element.value)) + "%";
  rate_value_element.textContent = computePlaybackSpeed(rate_slider_element.value).toFixed(2) + "x";
}

// WHAT: Synthesize the current utterance and cache the trimmed PCM bundle when inputs change.
// WHY: Avoids re-running the waveguide synthesizer on repeated playback or resize redraws for identical parameters.
function synthesizeIfNeeded() {
  const default_utterance = player_state.current_lang === "en-nz" ? "Kia ora!" : "konnichiwa";
  const input_text = (input_element.value || "").trim() || default_utterance;
  const synthesis_options = buildCurrentSynthesisOptions();
  const cache_key = JSON.stringify([input_text, synthesis_options]);
  if (player_state.cached_synthesis_bundle && player_state.cached_synthesis_key === cache_key) {
    return player_state.cached_synthesis_bundle;
  }

  const start_ms = performance.now();
  const preset_config = KUDA_PRESETS[synthesis_options.preset] || KUDA_PRESETS.kawaii;
  const merged_options = { ...preset_config, ...synthesis_options };
  const score_trajectories = buildScore(input_text, merged_options);
  const synthesis_result = synthKuda(input_text, synthesis_options);
  const elapsed_ms = Math.max(1, Math.round(performance.now() - start_ms));

  const active_span = findActiveAudioSpan(synthesis_result.samples, synthesis_result.sr);
  const bundle = {
    res: synthesis_result,
    trimmed: active_span.trimmed_samples,
    sc: score_trajectories,
    synthMs: elapsed_ms,
    trimStartSec: active_span.padded_start_index / synthesis_result.sr,
    trimDurSec: active_span.trimmed_samples.length / synthesis_result.sr,
  };
  dispatchPlayerAction({ type: "SET_CACHE", cached_synthesis_key: cache_key, cached_synthesis_bundle: bundle });
  synth_status_element.textContent = "Synth " + elapsed_ms + "ms · " + bundle.trimDurSec.toFixed(2) + "s · 24kHz";
  return bundle;
}

// WHAT: Lazily initialize the Web Audio context and 2048-bin analyser node on first playback.
// WHY: Browsers restrict AudioContext creation/resume until a user gesture, and reusing one graph avoids audio glitches.
function ensureAudioContext() {
  const AudioCtxConstructor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtxConstructor) return null;
  if (!player_state.audio_ctx) {
    const audio_ctx = new AudioCtxConstructor();
    const analyser_node = audio_ctx.createAnalyser();
    analyser_node.fftSize = 2048;
    analyser_node.smoothingTimeConstant = 0.65;
    analyser_node.connect(audio_ctx.destination);
    dispatchPlayerAction({ type: "SET_AUDIO_GRAPH", audio_ctx, analyser_node });
  }
  return player_state.audio_ctx;
}

// WHAT: Dismiss the autoplay unlock pill and record that audio is unlocked.
// WHY: Once the user grants audio playback, the prompt should not reappear on subsequent interactions.
function hideAutoplayPrompt() {
  dispatchPlayerAction({ type: "SET_AUTOPLAY_UNLOCK", awaiting_audio_unlock: false });
  if (autoplay_pill_element) autoplay_pill_element.hidden = true;
}

// WHAT: Reveal the autoplay unlock pill if initial auto-playback was blocked by browser policy.
// WHY: Gives the user a single-tap target to resume suspended Web Audio without cluttering unlocked sessions.
function showAutoplayPrompt() {
  if (player_state.autoplay_completed) return;
  dispatchPlayerAction({ type: "SET_AUTOPLAY_UNLOCK", awaiting_audio_unlock: true });
  if (autoplay_pill_element) autoplay_pill_element.hidden = false;
}

// WHAT: Halt any active audio buffer source, cancel the scope animation loop, and reset play button UI.
// WHY: Prevents overlapping voices and stale animation frames when re-triggering speech or switching presets.
function stopPlayback() {
  dispatchPlayerAction({ type: "MARK_AUTOPLAY_DONE" });
  if (autoplay_pill_element) autoplay_pill_element.hidden = true;
  if (player_state.active_source_node) {
    // WHY: Web Audio BufferSourceNode throws InvalidStateError if already stopped or disconnected.
    try { player_state.active_source_node.stop(); } catch (_) {}
    try { player_state.active_source_node.disconnect(); } catch (_) {}
  }
  if (player_state.animation_frame_id) {
    cancelAnimationFrame(player_state.animation_frame_id);
  }
  dispatchPlayerAction({ type: "SET_PLAYBACK", active_source_node: null, playback_started_at: 0, playback_duration_sec: 0 });
  dispatchPlayerAction({ type: "SET_ANIMATION_FRAME", animation_frame_id: 0 });
  play_button_element.classList.remove("playing");
  play_button_element.textContent = "Speak";
  drawScope(-1);
}

// WHAT: Synthesize if needed, schedule the trimmed PCM buffer on the Web Audio graph, and start scope animation.
// WHY: Coordinates audio playback with live waveform/spectrum visualization from a single entry point.
function startPlayback() {
  stopPlayback();
  const synthesis_bundle = synthesizeIfNeeded();
  const audio_ctx = ensureAudioContext();
  if (!audio_ctx) return;

  const audio_buffer = audio_ctx.createBuffer(1, synthesis_bundle.trimmed.length, synthesis_bundle.res.sr);
  audio_buffer.getChannelData(0).set(synthesis_bundle.trimmed);
  const buffer_source = audio_ctx.createBufferSource();
  buffer_source.buffer = audio_buffer;
  buffer_source.connect(player_state.analyser_node);
  dispatchPlayerAction({
    type: "SET_PLAYBACK",
    active_source_node: buffer_source,
    playback_started_at: audio_ctx.currentTime,
    playback_duration_sec: audio_buffer.duration,
  });

  if (audio_ctx.state === "suspended") {
    audio_ctx.resume().then(() => {
      if (player_state.active_source_node === buffer_source) {
        dispatchPlayerAction({ type: "SET_PLAYBACK_START", playback_started_at: audio_ctx.currentTime });
      }
    }).catch(() => {});
  }

  play_button_element.classList.add("playing");
  play_button_element.textContent = "Stop";

  buffer_source.onended = () => {
    if (player_state.active_source_node === buffer_source) {
      if (player_state.animation_frame_id) cancelAnimationFrame(player_state.animation_frame_id);
      dispatchPlayerAction({ type: "SET_PLAYBACK", active_source_node: null, playback_started_at: 0, playback_duration_sec: 0 });
      dispatchPlayerAction({ type: "SET_ANIMATION_FRAME", animation_frame_id: 0 });
      play_button_element.classList.remove("playing");
      play_button_element.textContent = "Speak";
      drawScope(-1);
    }
  };
  buffer_source.start();

  const renderAnimationTick = () => {
    if (!player_state.active_source_node) return;
    const elapsed_sec = audio_ctx.currentTime - player_state.playback_started_at;
    const progress_ratio = Math.max(0, Math.min(1, elapsed_sec / Math.max(0.01, player_state.playback_duration_sec)));
    drawScope(progress_ratio);
    if (progress_ratio < 1) {
      dispatchPlayerAction({ type: "SET_ANIMATION_FRAME", animation_frame_id: requestAnimationFrame(renderAnimationTick) });
    }
  };
  dispatchPlayerAction({ type: "SET_ANIMATION_FRAME", animation_frame_id: requestAnimationFrame(renderAnimationTick) });
}

// WHAT: Render the animated 4-branch Kelly-Lochbaum vocal tract cross-section, waveform playhead, and live FFT spectrum.
// WHY: Visualizes real-time articulatory geometry and acoustic output inside the 480x480 card.
function drawScope(playback_progress) {
  const device_pixel_ratio = Math.min(2, window.devicePixelRatio || 1);
  const canvas_width = scope_canvas_element.clientWidth || 458;
  const canvas_height = scope_canvas_element.clientHeight || 150;
  if (scope_canvas_element.width !== Math.round(canvas_width * device_pixel_ratio)
    || scope_canvas_element.height !== Math.round(canvas_height * device_pixel_ratio)) {
    scope_canvas_element.width = Math.round(canvas_width * device_pixel_ratio);
    scope_canvas_element.height = Math.round(canvas_height * device_pixel_ratio);
  }
  const canvas_ctx = scope_canvas_element.getContext("2d");
  canvas_ctx.save();
  canvas_ctx.scale(device_pixel_ratio, device_pixel_ratio);
  canvas_ctx.fillStyle = "#080b0e";
  canvas_ctx.fillRect(0, 0, canvas_width, canvas_height);

  const split_x = Math.round(canvas_width * 0.52);
  canvas_ctx.strokeStyle = "#1d2530";
  canvas_ctx.lineWidth = 1;
  canvas_ctx.beginPath();
  canvas_ctx.moveTo(split_x + 0.5, 8);
  canvas_ctx.lineTo(split_x + 0.5, canvas_height - 8);
  canvas_ctx.stroke();

  if (!player_state.cached_synthesis_bundle) { canvas_ctx.restore(); return; }
  const { sc: score_trajectories, trimmed: trimmed_samples, trimStartSec: trim_start_sec, trimDurSec: trim_duration_sec } = player_state.cached_synthesis_bundle;

  const cursor_sec = playback_progress >= 0
    ? (trim_start_sec + playback_progress * trim_duration_sec)
    : (trim_start_sec + trim_duration_sec * 0.35);
  const frame_idx = Math.max(0, Math.min(score_trajectories.n - 1, Math.floor(cursor_sec / score_trajectories.fpz)));
  const area_sections_array = score_trajectories.A_tr[frame_idx];
  const velum_opening = score_trajectories.velSm[frame_idx] || 0;
  const frication_level = score_trajectories.fricSm[frame_idx] || 0;
  const injection_section = score_trajectories.fricJ_tr[frame_idx] || 27;
  const current_f0_hz = score_trajectories.f0_fr[frame_idx] || Number(pitch_slider_element.value);
  const voicing_level = score_trajectories.voSm[frame_idx] || 0;

  const tract_x0 = 12;
  const tract_x1 = split_x - 12;
  const tract_width = tract_x1 - tract_x0;
  const mouth_y = Math.round(canvas_height * 0.64);
  const nasal_y = Math.round(canvas_height * 0.33);
  const radius_scale = Math.min(22, canvas_height * 0.145);

  const velum_x = tract_x0 + (14 / 30) * tract_width;
  const velum_alpha = Math.min(1, velum_opening / 1.4);
  canvas_ctx.beginPath();
  canvas_ctx.moveTo(velum_x, mouth_y - Math.sqrt(Math.max(0.05, area_sections_array[14])) * radius_scale * 0.45);
  canvas_ctx.quadraticCurveTo(velum_x + tract_width * 0.08, nasal_y - 10, tract_x1 - 4, nasal_y - 5);
  canvas_ctx.lineTo(tract_x1 - 4, nasal_y + 5);
  canvas_ctx.quadraticCurveTo(velum_x + tract_width * 0.08, nasal_y + 4, velum_x + 10, mouth_y - Math.sqrt(Math.max(0.05, area_sections_array[15])) * radius_scale * 0.45);
  canvas_ctx.closePath();
  canvas_ctx.fillStyle = "rgba(44, 165, 141, " + (0.07 + 0.38 * velum_alpha).toFixed(3) + ")";
  canvas_ctx.fill();
  canvas_ctx.strokeStyle = "rgba(44, 165, 141, " + (0.28 + 0.65 * velum_alpha).toFixed(3) + ")";
  canvas_ctx.lineWidth = 1.1;
  canvas_ctx.stroke();

  const sinus_x = velum_x + tract_width * 0.14;
  const sinus_y = nasal_y - 7;
  canvas_ctx.strokeStyle = "rgba(44, 165, 141, " + (0.35 + 0.45 * velum_alpha).toFixed(3) + ")";
  canvas_ctx.beginPath();
  canvas_ctx.moveTo(sinus_x, sinus_y);
  canvas_ctx.lineTo(sinus_x - 5, sinus_y - 10);
  canvas_ctx.stroke();

  const piriform_x = tract_x0 + (4 / 30) * tract_width;
  const piriform_y = mouth_y + Math.sqrt(Math.max(0.02, area_sections_array[4])) * radius_scale * 0.56;
  canvas_ctx.strokeStyle = "rgba(217, 155, 56, 0.55)";
  canvas_ctx.beginPath();
  canvas_ctx.moveTo(piriform_x, piriform_y);
  canvas_ctx.lineTo(piriform_x - 4, piriform_y + 10);
  canvas_ctx.stroke();

  canvas_ctx.beginPath();
  for (let section_idx = 0; section_idx < 31; section_idx++) {
    const coord_x = tract_x0 + (section_idx / 30) * tract_width;
    const radius_px = Math.sqrt(Math.max(0.02, area_sections_array[section_idx])) * radius_scale * 0.56;
    if (section_idx === 0) canvas_ctx.moveTo(coord_x, mouth_y - radius_px);
    else canvas_ctx.lineTo(coord_x, mouth_y - radius_px);
  }
  for (let section_idx = 30; section_idx >= 0; section_idx--) {
    const coord_x = tract_x0 + (section_idx / 30) * tract_width;
    const radius_px = Math.sqrt(Math.max(0.02, area_sections_array[section_idx])) * radius_scale * 0.56;
    canvas_ctx.lineTo(coord_x, mouth_y + radius_px);
  }
  canvas_ctx.closePath();
  canvas_ctx.fillStyle = "rgba(217, 155, 56, " + (0.14 + 0.16 * voicing_level).toFixed(3) + ")";
  canvas_ctx.fill();
  canvas_ctx.strokeStyle = voicing_level > 0.25 ? "#d99b38" : "#8f9ba8";
  canvas_ctx.lineWidth = 1.5;
  canvas_ctx.stroke();

  if (voicing_level > 0.15) {
    canvas_ctx.fillStyle = "rgba(232, 93, 63, " + (0.35 + 0.55 * voicing_level).toFixed(3) + ")";
    canvas_ctx.beginPath();
    canvas_ctx.arc(tract_x0 + 2, mouth_y, 3 + 3.5 * voicing_level, 0, Math.PI * 2);
    canvas_ctx.fill();
  }

  if (frication_level > 0.12 && injection_section > 4) {
    const dipole_x = tract_x0 + (Math.min(30, injection_section) / 30) * tract_width;
    canvas_ctx.fillStyle = "rgba(44, 165, 141, " + Math.min(0.9, frication_level * 0.75).toFixed(3) + ")";
    canvas_ctx.beginPath();
    canvas_ctx.arc(dipole_x, mouth_y, 3 + Math.min(7, frication_level * 5.5), 0, Math.PI * 2);
    canvas_ctx.fill();
  }

  canvas_ctx.fillStyle = "#657180";
  canvas_ctx.font = "9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  canvas_ctx.fillText("Glottis", tract_x0, canvas_height - 6);
  canvas_ctx.fillText("Nasal", tract_x1 - 30, nasal_y - 9);
  canvas_ctx.fillText("Lips", tract_x1 - 22, canvas_height - 6);
  tract_hud_element.textContent = playback_progress >= 0
    ? ("Vocal Tract · F0 " + Math.round(current_f0_hz) + "Hz" + (velum_opening > 0.4 ? " · Nasal" : frication_level > 0.25 ? " · Turb" : ""))
    : "Vocal Tract M=31+23+10+3";

  const right_x0 = split_x + 10;
  const right_width = Math.max(24, canvas_width - right_x0 - 10);
  const wave_y0 = 22;
  const wave_height = Math.round((canvas_height - 32) * 0.46);
  const wave_center_y = wave_y0 + wave_height * 0.5;
  canvas_ctx.strokeStyle = "#18202a";
  canvas_ctx.beginPath();
  canvas_ctx.moveTo(right_x0, wave_center_y);
  canvas_ctx.lineTo(right_x0 + right_width, wave_center_y);
  canvas_ctx.stroke();

  const samples_per_column = Math.max(1, Math.floor(trimmed_samples.length / right_width));
  canvas_ctx.strokeStyle = "#2ca58d";
  canvas_ctx.lineWidth = 1.05;
  canvas_ctx.beginPath();
  for (let column_idx = 0; column_idx < right_width; column_idx++) {
    const span_start = column_idx * samples_per_column;
    const span_end = Math.min(trimmed_samples.length, span_start + samples_per_column);
    let min_amp = 0;
    let max_amp = 0;
    for (let sample_idx = span_start; sample_idx < span_end; sample_idx++) {
      const sample_val = trimmed_samples[sample_idx];
      if (sample_val < min_amp) min_amp = sample_val;
      if (sample_val > max_amp) max_amp = sample_val;
    }
    canvas_ctx.moveTo(right_x0 + column_idx + 0.5, wave_center_y - max_amp * (wave_height * 0.48));
    canvas_ctx.lineTo(right_x0 + column_idx + 0.5, wave_center_y - min_amp * (wave_height * 0.48));
  }
  canvas_ctx.stroke();

  if (playback_progress >= 0) {
    const playhead_x = right_x0 + playback_progress * right_width;
    canvas_ctx.strokeStyle = "#e85d3f";
    canvas_ctx.lineWidth = 1.6;
    canvas_ctx.beginPath();
    canvas_ctx.moveTo(playhead_x, wave_y0);
    canvas_ctx.lineTo(playhead_x, wave_y0 + wave_height);
    canvas_ctx.stroke();
  }

  const spectrum_y0 = wave_y0 + wave_height + 10;
  const spectrum_y1 = canvas_height - 14;
  const spectrum_height = Math.max(20, spectrum_y1 - spectrum_y0);
  const actual_sample_rate = player_state.audio_ctx ? player_state.audio_ctx.sampleRate : 24000;
  const max_fft_bin = Math.min(player_state.live_frequency_bins.length - 1, Math.round((6000 / actual_sample_rate) * 2048));
  canvas_ctx.beginPath();
  let has_live_spectrum = false;
  if (playback_progress >= 0 && player_state.analyser_node && player_state.active_source_node) {
    player_state.analyser_node.getFloatFrequencyData(player_state.live_frequency_bins);
    let peak_db = -120;
    for (let bin_idx = 2; bin_idx < max_fft_bin; bin_idx++) {
      if (player_state.live_frequency_bins[bin_idx] > peak_db) peak_db = player_state.live_frequency_bins[bin_idx];
    }
    if (peak_db > -92) {
      has_live_spectrum = true;
      for (let column_idx = 0; column_idx < right_width; column_idx++) {
        const bin_idx = Math.max(1, Math.min(max_fft_bin - 1, Math.round((column_idx / right_width) * max_fft_bin)));
        const relative_db = Math.max(-52, Math.min(0, player_state.live_frequency_bins[bin_idx] - peak_db));
        const plot_y = spectrum_y0 + ((-relative_db) / 52) * spectrum_height;
        if (column_idx === 0) canvas_ctx.moveTo(right_x0 + column_idx, plot_y);
        else canvas_ctx.lineTo(right_x0 + column_idx, plot_y);
      }
    }
  }
  if (!has_live_spectrum) {
    canvas_ctx.moveTo(right_x0, spectrum_y1 - 2);
    canvas_ctx.lineTo(right_x0 + right_width, spectrum_y1 - 2);
  }
  canvas_ctx.strokeStyle = has_live_spectrum ? "#d99b38" : "#2b3644";
  canvas_ctx.lineWidth = 1.25;
  canvas_ctx.stroke();
  if (has_live_spectrum) {
    canvas_ctx.lineTo(right_x0 + right_width, spectrum_y1);
    canvas_ctx.lineTo(right_x0, spectrum_y1);
    canvas_ctx.closePath();
    canvas_ctx.fillStyle = "rgba(217, 155, 56, 0.16)";
    canvas_ctx.fill();
  }

  canvas_ctx.fillStyle = "#657180";
  canvas_ctx.font = "9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  for (const [freq_tick_hz, tick_label] of [[1000, "1k"], [3000, "3k"], [5500, "5.5k"]]) {
    const label_x = right_x0 + (freq_tick_hz / 6000) * right_width;
    if (label_x < right_x0 + right_width - 16) canvas_ctx.fillText(tick_label, label_x - 6, canvas_height - 3);
  }
  wave_hud_element.textContent = has_live_spectrum ? "LIVE FFT 0–6kHz" : "Waveform / FFT 0–6kHz";
  canvas_ctx.restore();
}

play_button_element.addEventListener("click", () => {
  if (player_state.active_source_node) stopPlayback(); else startPlayback();
});
input_element.addEventListener("keydown", (key_event) => {
  if (key_event.key === "Enter") { key_event.preventDefault(); startPlayback(); }
});
scope_canvas_element.addEventListener("click", () => startPlayback());

sample_button_elements.forEach((sample_button) => {
  sample_button.addEventListener("click", () => {
    sample_button_elements.forEach((candidate_btn) => candidate_btn.classList.toggle("active", candidate_btn === sample_button));
    input_element.value = sample_button.dataset.text;
    startPlayback();
  });
});

lang_button_elements.forEach((lang_button) => {
  lang_button.addEventListener("click", () => {
    const next_lang = lang_button.dataset.lang;
    if (next_lang !== "ja" && next_lang !== "en-nz") return;
    dispatchPlayerAction({ type: "SET_LANG", lang_code: next_lang });
    lang_button_elements.forEach((candidate_btn) => candidate_btn.classList.toggle("active", candidate_btn === lang_button));
    const lang_samples = SAMPLES_BY_LANG_DICTIONARY[next_lang] || SAMPLES_BY_LANG_DICTIONARY.ja;
    sample_button_elements.forEach((sample_button, sample_idx) => {
      const sample_entry = lang_samples[sample_idx];
      if (!sample_entry) return;
      sample_button.textContent = sample_entry.label;
      sample_button.dataset.text = sample_entry.text;
      sample_button.classList.toggle("active", sample_idx === 0);
    });
    if (lang_samples[0]) input_element.value = lang_samples[0].text;
    input_element.placeholder = next_lang === "en-nz"
      ? "New Zealand English (e.g. Kia ora, fish and chips!)"
      : "Kana / Romaji OK (e.g. konnichiwa!)";
    startPlayback();
  });
});

preset_button_elements.forEach((preset_button) => {
  preset_button.addEventListener("click", () => {
    const next_preset = preset_button.dataset.preset;
    dispatchPlayerAction({ type: "SET_PRESET", preset_name: next_preset });
    preset_button_elements.forEach((candidate_btn) => candidate_btn.classList.toggle("active", candidate_btn === preset_button));
    const preset_config = KUDA_PRESETS[next_preset];
    if (preset_config) {
      pitch_slider_element.value = String(Math.round(preset_config.hz));
      breath_slider_element.value = String(BREATH_PRESET_PERCENT_DICTIONARY[next_preset] ?? 30);
      const log_speed = Math.max(-1, Math.min(1, Math.log2(1.0 / preset_config.rate)));
      rate_slider_element.value = log_speed.toFixed(2);
      updateKnobDisplayText();
    }
    startPlayback();
  });
});

for (const slider_element of [pitch_slider_element, breath_slider_element, rate_slider_element]) {
  slider_element.addEventListener("input", updateKnobDisplayText);
  slider_element.addEventListener("change", () => startPlayback());
}

seed_button_element.addEventListener("click", () => {
  dispatchPlayerAction({ type: "CYCLE_SEED" });
  seed_button_element.textContent = "seed " + player_state.current_seed;
  startPlayback();
});

if (save_button_element) {
  save_button_element.addEventListener("click", () => {
    const synthesis_bundle = synthesizeIfNeeded();
    const wav_blob = new Blob([synthesis_bundle.res.wav], { type: "audio/wav" });
    const blob_url = URL.createObjectURL(wav_blob);
    const download_anchor = document.createElement("a");
    download_anchor.href = blob_url;
    download_anchor.download = "tokiko_" + player_state.current_lang + "_" + player_state.current_preset + "_" + player_state.current_seed + ".wav";
    document.body.appendChild(download_anchor);
    download_anchor.click();
    download_anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blob_url), 1000);
    save_button_element.textContent = "Saved";
    setTimeout(() => { save_button_element.textContent = "Save WAV"; }, 1800);
  });
}

window.addEventListener("message", (message_event) => {
  if (!message_event.data || message_event.data.type !== "tokiko:getWav" || !message_event.source) return;
  const synthesis_bundle = synthesizeIfNeeded();
  const target_origin = (message_event.origin && message_event.origin !== "null") ? message_event.origin : "*";
  message_event.source.postMessage({
    type: "tokiko:wav",
    wav: synthesis_bundle.res.wav,
    filename: "tokiko_" + player_state.current_lang + "_" + player_state.current_preset + "_" + player_state.current_seed + ".wav",
  }, target_origin);
});

window.addEventListener("resize", () => drawScope(-1));

const onFirstUserGesture = (gesture_event) => {
  if (!player_state.awaiting_audio_unlock || player_state.autoplay_completed) return;
  const gesture_target = gesture_event.target;
  const is_interactive_control = gesture_target && gesture_target.closest && gesture_target.closest("button, input, a, label, #scope");
  if (is_interactive_control) {
    dispatchPlayerAction({ type: "MARK_AUTOPLAY_DONE" });
    hideAutoplayPrompt();
    return;
  }
  startPlayback();
};
window.addEventListener("pointerdown", onFirstUserGesture, { capture: true });
window.addEventListener("keydown", onFirstUserGesture, { capture: true });

updateKnobDisplayText();
(() => {
  const query_params = new URLSearchParams(window.location.search || "");
  const want_autoplay = query_params.get("autoplay") !== "0";
  const audio_ctx = want_autoplay ? ensureAudioContext() : null;
  const resume_promise = (audio_ctx && audio_ctx.state === "suspended")
    ? audio_ctx.resume().catch(() => {})
    : Promise.resolve();

  synthesizeIfNeeded();
  drawScope(-1);

  if (!want_autoplay || !audio_ctx) return;

  const launchPlaybackIfReady = () => {
    if (!player_state.autoplay_completed && audio_ctx.state === "running") {
      startPlayback();
      return true;
    }
    return false;
  };

  if (launchPlaybackIfReady()) return;

  audio_ctx.addEventListener("statechange", () => {
    launchPlaybackIfReady();
  });
  resume_promise.then(() => {
    if (!launchPlaybackIfReady() && !player_state.autoplay_completed) showAutoplayPrompt();
  });
  setTimeout(() => {
    if (!player_state.autoplay_completed && !launchPlaybackIfReady()) showAutoplayPrompt();
  }, 180);
})();
})();
</script>
</body>
</html>
`;
}

// WHAT: Render the outer GitHub Pages share wrapper page (`index.html`) with Twitter/OG player card metadata.
// WHY: Hosts the sandboxed `player.html` iframe and bridges WAV export via `postMessage`.
function renderSharePageHtml(engine_size_kb) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="tokiko (KUDA ${PLAYER_VERSION}) — ${engine_size_kb}KB, 0B weights, zero-dependency pure JS 4-branch Kelly-Lochbaum physical vocal tract synthesizer. Speaks Japanese & New Zealand English live in an X square card.">
<meta name="twitter:card" content="player">
<meta name="twitter:title" content="tokiko / KUDA ${PLAYER_VERSION} — ${engine_size_kb}KB, 0B-Weights Virtual Vocal Organ (Pure JS)">
<meta name="twitter:description" content="0 bytes of recordings, no trained models. A pure JS virtual vocal organ speaking Japanese & New Zealand English from a 4-branch Kelly-Lochbaum waveguide (oral 31 + nasal 23 + sinus 10 + piriform 3). Play and animate the vocal tract right on the card.">
<meta name="twitter:image" content="${GITHUB_PAGES_BASE_URL}/assets/tokiko_square.jpg">
<meta name="twitter:player" content="${GITHUB_PAGES_BASE_URL}/player.html?v=${PLAYER_REVISION}">
<meta name="twitter:player:width" content="480">
<meta name="twitter:player:height" content="480">
<meta property="og:type" content="website">
<meta property="og:url" content="${GITHUB_PAGES_BASE_URL}/">
<meta property="og:title" content="tokiko / KUDA ${PLAYER_VERSION} — ${engine_size_kb}KB, 0B-Weights Virtual Vocal Organ (Pure JS)">
<meta property="og:description" content="0 bytes of recordings, no trained models. A pure JS virtual vocal organ speaking Japanese & New Zealand English from a 4-branch vocal tract waveguide.">
<meta property="og:image" content="${GITHUB_PAGES_BASE_URL}/assets/tokiko_square.jpg">
<meta property="og:image:width" content="1024">
<meta property="og:image:height" content="1024">
<title>tokiko / KUDA ${PLAYER_VERSION} — Virtual Vocal Organ | hellonearthis/tokiko</title>
<style>
  :root {
    --bg: #080a0d;
    --surface: #12171e;
    --border: #232c37;
    --text: #f2ede4;
    --muted: #8f9ba8;
    --dim: #667280;
    --accent: #e85d3f;
    --brass: #d99b38;
    --teal: #2ca58d;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px 14px 36px;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  .wrap {
    max-width: 480px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .player-frame {
    width: 100%;
    aspect-ratio: 1 / 1;
    max-width: 480px;
    max-height: 480px;
    border-radius: 14px;
    overflow: hidden;
    border: 1px solid var(--border);
    background: #0c0f12;
    display: block;
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
  }
  .btn {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 700;
    text-decoration: none;
    cursor: pointer;
    font-family: inherit;
    transition: border-color 0.12s, color 0.12s;
  }
  .btn:hover { border-color: var(--teal); color: var(--teal); }
  .btn.primary {
    background: var(--accent);
    color: #fffaf5;
    border-color: var(--accent);
  }
  .btn.primary:hover { opacity: 0.92; color: #fffaf5; }
  .ver-panel {
    padding: 9px 11px;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--border);
    font-size: 11px;
    color: var(--muted);
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .ver-panel .vh {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: var(--dim);
  }
  .ver-panel strong { color: var(--brass); }
  @media (max-width: 500px) {
    body { padding: 12px 8px 24px; }
    .player-frame { aspect-ratio: auto; height: 480px; }
  }
</style>
</head>
<body>
<main class="wrap">
  <iframe id="playerFrame" class="player-frame" src="./player.html?v=${PLAYER_REVISION}" title="tokiko / KUDA ${PLAYER_VERSION} Square Live Player"
    allow="autoplay"
    sandbox="allow-popups allow-same-origin allow-scripts allow-presentation allow-downloads"></iframe>

  <div class="actions">
    <button id="wavOutBtn" class="btn" type="button">Save WAV</button>
    <button id="copyUrlBtn" class="btn primary" type="button">Copy X Share URL</button>
    <a class="btn" href="${GITHUB_REPOSITORY_URL}" target="_blank" rel="noopener noreferrer">GitHub (${engine_size_kb}KB Pure JS)</a>
  </div>

  <section class="ver-panel" aria-label="Version info">
    <div class="vh">
      <span><strong>${PLAYER_VERSION}</strong> · Virtual Vocal Organ KUDA</span>
      <span>MIT · 0B Weights</span>
    </div>
    <div>Changes: ${VERSION_RELEASE_NOTE}</div>
  </section>
</main>
<script>
const player_frame_element = document.getElementById("playerFrame");
const wav_output_button = document.getElementById("wavOutBtn");
const copy_url_button = document.getElementById("copyUrlBtn");

window.addEventListener("message", function (message_event) {
  if (!message_event.data || message_event.data.type !== "tokiko:wav" || !message_event.data.wav) return;
  if (player_frame_element && message_event.source !== player_frame_element.contentWindow) return;
  const wav_blob = new Blob([message_event.data.wav], { type: "audio/wav" });
  const blob_url = URL.createObjectURL(wav_blob);
  const download_anchor = document.createElement("a");
  download_anchor.href = blob_url;
  download_anchor.download = message_event.data.filename || "tokiko.wav";
  document.body.appendChild(download_anchor);
  download_anchor.click();
  download_anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blob_url), 1000);
  wav_output_button.textContent = "WAV saved";
  setTimeout(() => { wav_output_button.textContent = "Save WAV"; }, 1800);
});

wav_output_button.addEventListener("click", function () {
  if (player_frame_element && player_frame_element.contentWindow) {
    player_frame_element.contentWindow.postMessage({ type: "tokiko:getWav" }, "*");
  }
});

copy_url_button.addEventListener("click", function () {
  const share_url = "${GITHUB_PAGES_BASE_URL}/";
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(share_url).then(() => {
      copy_url_button.textContent = "Copied";
      setTimeout(() => { copy_url_button.textContent = "Copy X Share URL"; }, 2000);
    });
  }
});
</script>
</body>
</html>
`;
}

// WHAT: Execute the build pipeline and emit 4-bucket CLI results.
// WHY: Isolates filesystem I/O in the outermost entrypoint so HTML/JS renderers remain pure.
function runBuildEntrypoint() {
  const parsed_cli = parseBuildCliArguments(process.argv.slice(2));
  const usage_line = "Usage: node tools/build_player.mjs [--out <dir>] [--json] [outDir]";

  const emitBuildOutcome = (exit_code, payload, human_message) => {
    if (parsed_cli.json_mode_enabled) {
      process.stdout.write(JSON.stringify(payload) + "\n");
    } else if (exit_code === 0) {
      console.log(human_message);
    } else {
      console.error(human_message);
    }
    process.exit(exit_code);
  };

  if (parsed_cli.show_help) {
    emitBuildOutcome(0, { ok: true, code: "OK", transient: false, usage: usage_line }, usage_line);
  }
  if (parsed_cli.parse_error) {
    emitBuildOutcome(
      3,
      { ok: false, code: "CLI_USAGE_ERROR", transient: false, error: parsed_cli.parse_error, usage: usage_line },
      `${parsed_cli.parse_error}\n${usage_line}`
    );
  }

  let module_sources_array;
  try {
    module_sources_array = ENGINE_MODULE_FILES_ARRAY.map((module_filename) => (
      fs.readFileSync(path.join(REPOSITORY_ROOT_DIRECTORY, module_filename), "utf8")
    ));
  } catch (read_error) {
    const error_message = read_error instanceof Error ? read_error.message : String(read_error);
    emitBuildOutcome(
      2,
      { ok: false, code: "ENVIRONMENT_IO_ERROR", transient: true, error: error_message },
      `Failed to read engine modules: ${error_message}`
    );
  }

  const total_engine_bytes = module_sources_array.reduce((byte_sum, module_source) => byte_sum + Buffer.byteLength(module_source, "utf8"), 0);
  const engine_size_kb = Math.round(total_engine_bytes / 1000);
  const compact_engine_source = buildCompactEmbeddedEngineSource(module_sources_array);
  const player_html = renderSquarePlayerHtml(compact_engine_source, engine_size_kb);
  const share_html = renderSharePageHtml(engine_size_kb);

  try {
    fs.mkdirSync(parsed_cli.output_directory, { recursive: true });
    fs.writeFileSync(path.join(parsed_cli.output_directory, "player.html"), player_html, "utf8");
    fs.writeFileSync(path.join(parsed_cli.output_directory, "index.html"), share_html, "utf8");
  } catch (write_error) {
    const error_message = write_error instanceof Error ? write_error.message : String(write_error);
    emitBuildOutcome(
      2,
      { ok: false, code: "ENVIRONMENT_IO_ERROR", transient: true, outDir: parsed_cli.output_directory, error: error_message },
      `Failed to write player artifacts: ${error_message}`
    );
  }

  const player_kb = Math.round(Buffer.byteLength(player_html) / 1024);
  const index_kb = Math.round(Buffer.byteLength(share_html) / 1024);
  emitBuildOutcome(
    0,
    {
      ok: true,
      code: "OK",
      transient: false,
      version: PLAYER_VERSION,
      outDir: parsed_cli.output_directory,
      playerBytes: Buffer.byteLength(player_html),
      indexBytes: Buffer.byteLength(share_html),
    },
    `Built ${PLAYER_VERSION} -> player.html (${player_kb} KB), index.html (${index_kb} KB)`
  );
}

runBuildEntrypoint();
