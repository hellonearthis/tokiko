# tokiko

**Virtual Vocal Organ — KUDA (`kuda.mjs`)**

A single-file pure JavaScript (~68 KB) **4-branch Kelly–Lochbaum physical vocal tract** Japanese speech synthesis engine with 0 bytes of trained weights, 0 external dependencies, and 0 static `import` statements.

It runs directly in both Node.js and browsers, and is kept compact enough for the entire vocal organ source code to fit inside a local LLM's context window.

- **Live Demo (X Square Player Card)**: [https://poidowl.github.io/tokiko/](https://poidowl.github.io/tokiko/) (regenerate with: `node tools/build_player.mjs`)

## Features

- **0-byte weights, 0 dependencies, 0 EQ**: Generates waveforms purely from physical modeling with no recorded samples or neural weights
- **4-branch vocal tract digital waveguide** (88.2 kHz 2x oversampled scattering lattice)
  - Main vocal tract `M=31` (L = 12.4 cm)
  - Nasal tract `MN=23` + continuous velopharyngeal gate
  - Closed-end paranasal sinus side branch `MS=10`
  - Piriform fossa side branch `MP=3`
- **Glottal source, aerodynamic turbulence, and Japanese phonological rules**
  - Glottal flow (Fant-LF smooth return phase + mucosal micro-fluctuation + posterior glottal chink aspiration)
  - 4-channel isolated dipole turbulence (alveolar sibilant, palatal sibilant, place-specific plosive burst, and glottal aspiration)
  - Japanese pitch-accent rules, particle "ha" -> "wa", vowel lengthening, high-vowel devoicing, and deterministic RNG `seed`

## Quick Start

### CLI (Node.js)

```bash
# Japanese kana or Romaji input
node kuda.mjs -o out.wav "watashi, nihongo, chotto shaberemasu"
node kuda.mjs -o romaji.wav "konnichiwa, sekai! JavaScript de shabette ma-su!"
node kuda.mjs --preset genki -o genki.wav "shijuho'o-sho-o, ge'tto/su'zzo!"
node kuda.mjs --preset amae --sr 44100 -o amae.wav "ohayou, kyou wa, ii tenki da ne"
```

### ESM (Node.js & Browser)

```js
import { synthKuda, KUDA_PRESETS } from "./kuda.mjs";

const { wav, samples, sr } = synthKuda("daijoubu, kitto, umaku, iku yo", {
  preset: "kawaii", // "kawaii" | "amae" | "genki"
  srOut: 24000,     // 24000 | 44100
  seed: 2024,       // Bit-exact reproducible output for identical text + seed
});
```

Input text accepts Hiragana, Katakana, and Romaji. Use `'` to mark an accent nucleus, `/` for phrase boundaries, and commas (`,` or `、`) for short pauses.

Physical background, code-to-physics mappings, and academic references for human readers are documented in [README4HUMAN.md](./README4HUMAN.md).

## License

[MIT License](./LICENSE)
