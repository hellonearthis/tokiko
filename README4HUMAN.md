# README4HUMAN — Physical Background & References for tokiko / KUDA

> [!NOTE]
> [`README.md`](./README.md) is intentionally kept minimal so a local LLM can load it into context alongside [`kuda.mjs`](./kuda.mjs).  
> This file is for **human readers** and provides the design background, a mapping between vocal-tract physics and the code, and the bibliography.

---

## What is this? (High-Level Overview)

**tokiko** (engine name: **KUDA** / 管, meaning "tube") is a **pure-DSP physical modeling speech synthesis engine** that speaks Japanese from a single ~68 KB JavaScript file ([`kuda.mjs`](./kuda.mjs))—using zero recorded samples, zero neural network weights, and zero external libraries.

Whereas modern neural TTS systems learn statistical patterns from large speech corpora, KUDA directly simulates **human vocal tract anatomy and the acoustic wave equations in air**:

- **Vocal Organ**: [`kuda.mjs`](./kuda.mjs) — 4-branch digital waveguide vocal tract + glottal flow + aerodynamic turbulence + Japanese phonological rules
- **Brain**: Humans or LLMs capable of reading the entire codebase directly design and tune physical parameters and articulatory rules
- **Ear**: External speech recognition (Dual-ASR) and acoustic analyzers were used *only* during development/validation to measure intelligibility and naturalness (none are bundled with the engine)

It originally grew out of [poidowl/tsukinami](https://github.com/poidowl/tsukinami) (`kuda` branch) to break past the limitations of 5-pole cascade IIR formant synthesis, and was spun out as a standalone **Virtual Vocal Organ** in `poidowl/tokiko`.

---

## Physical Model to `kuda.mjs` Code Mapping

Below is how each module and identifier in [`kuda.mjs`](./kuda.mjs) maps to acoustic physics and speech science literature:

| Physical Mechanism | Implementation / Identifiers in `kuda.mjs` | Primary Reference |
| --- | --- | --- |
| **1D Acoustic Tube Digital Waveguide** | Main vocal tract `M = 31` (`L = 12.4 cm` @ 88.2 kHz 2x oversampled scattering lattice), reflection coefficient `k[j] = (A[j] - A[j+1]) / (A[j] + A[j+1])` | Kelly & Lochbaum (1962) |
| **3-Port Branch Scattering Junction** | Pressure-conserving junction `PJ = 2 * (Aa*pa + Ab*pb + Ac*pc) / (Aa + Ab + Ac)` coupling three physiological side branches | Kelly & Lochbaum (1962) |
| **Nasal Tract Side Branch + Continuous Velopharyngeal Gate** | Nasal tract `MN = 23` (branched at `VEL_J = 14`), continuous opening/closing `velGate = Math.min(1.0, velA / 0.12)` | Dang, Honda & Suzuki (1994) |
| **Closed-End Paranasal Sinus Side Branch** | 4.0 cm sinus cavity `MS = 10` (branched at `SIN_J = 15`, coupling area `acSinus = 0.18` cm², closed-end reflection `0.90`) | Dang, Honda & Suzuki (1994) |
| **Piriform Fossa Side Branch** | Shallow young-female piriform fossa `MP = 3` (branched at `PIR_J = 4`, creating an antiresonance spectral trough in the 4–5 kHz band) | Dang & Honda (1997) |
| **Glottal Flow (LF Model + Rd Control)** | Two-stage exponential return phase `ta1` / `ta2`, unified wave-shape parameter `rd` (`rd_base` / `rd_tail`) -> `oq`, `rkp`, `tp`, `ta1` | Fant, Liljencrants & Lin (1985); Fant (1995) |
| **Female Breathiness & Posterior Glottal Chink** | Posterior chink airflow `chinkAmp`, 3-pole warm breath filters `asp` / `aspMid`, utterance-final breath release `sigh` | Klatt & Klatt (1990) |
| **Epilarynx Collar & Source–Tract Interaction** | Soft-mucosa epilarynx `j = 0..3` (`epiLoss`), vocal-tract reflected pressure feedback `pLoad = Math.tanh(L[0] * 1.3)` | Titze & Story (1997) |
| **Lip & Nostril Radiation Impedance** | Equivalent radius `aLip = Math.sqrt(lipArea / Math.PI)`, cutoff frequency `fRad`, radiation gain `lipGain = Math.sqrt(lipArea / 3.0)` | Flanagan (1972) |
| **Aerodynamic Dipole Turbulence & Coarticulation** | Four isolated turbulence channels (`sibAlvF`, `sibPalF`, `broadF`, `burstDrive`), sublingual cavity `sibPalCav`, velar place coarticulation `velA` / `vel` / `velF` | Stevens (1998) |
| **Zero-Ringing Anti-Aliasing LPF** | `applyAntiAliasLpf`: 4th-order Linkwitz–Riley LPF (two cascaded `Q = 1/√2` biquad stages, 24 dB/oct when downsampling to 24 kHz) | Linkwitz (1976) |

---

## References

### A. Vocal Tract Waveguide & Side Branches

1. **Kelly, J. L., Jr., & Lochbaum, C. C. (1962).** "Speech synthesis." *Proceedings of the Fourth International Congress on Acoustics (ICA)*, Copenhagen, Paper G42.
   - The foundational model discretizing the vocal tract into a sequence of equal-length cylindrical tubes and computing forward/backward traveling waves across a time-domain scattering lattice. Forms the basis of the main tract and 3-port branch scattering in `kuda.mjs`.
2. **Dang, J., Honda, K., & Suzuki, H. (1994).** "Morphological and acoustical analysis of the nasal and the paranasal cavities." *Journal of the Acoustical Society of America*, 96(4), 2088–2100.
   - Acoustic analysis of the nasal and paranasal cavities (such as the maxillary sinuses) based on MRI measurements. Provides the design basis for the nasal tract (`MN=23`) and closed-end sinus side branch (`MS=10`, coupling area `0.18` cm²) that shape natural nasal and nasalized vowel resonance.
3. **Dang, J., & Honda, K. (1997).** "Acoustic characteristics of the piriform fossa in models and humans." *Journal of the Acoustical Society of America*, 101(1), 456–465.
   - Demonstrates that the piriform fossa above the larynx produces an antiresonance spectral trough around 4–5 kHz. Implemented via the `MP=3 @ PIR_J=4` side branch, giving the young female voice its clarity and acoustic depth.

### B. Glottal Source, Voice Quality & Radiation

4. **Fant, G., Liljencrants, J., & Lin, Q. (1985).** "A four-parameter model of glottal flow." *STL-QPSR (Speech Transmission Laboratory Quarterly Progress and Status Report)*, 26(4), 1–13.
   - The original LF model parameterizing glottal closure abruptness and exponential return phase. Forms the basis for the glottal pulse shape (`tp`, `te`, `ta1` / `ta2`) in `kuda.mjs`.
5. **Fant, G. (1995).** "The LF-model revisited. Transformations and frequency domain analysis." *STL-QPSR*, 36(2–3), 119–156.
   - Unifies LF model parameters into a single waveshape parameter `Rd`. Used to map preset `rd_base` / `rd_tail` (`kawaii` / `amae` / `genki`) into `oq`, `rkp`, and `ta1`.
6. **Klatt, D. H., & Klatt, L. C. (1990).** "Analysis, synthesis, and perception of voice quality variations among female and male talkers." *Journal of the Acoustical Society of America*, 87(2), 820–857.
   - Classic study analyzing leakage airflow through the posterior glottal chink, aspiration noise, and spectral tilt characteristic of female speakers. Basis for `chinkAmp`, the 3-pole warm breath filters (`asp`, `aspMid`), and phrase-final breath release (`sigh`).
7. **Titze, I. R., & Story, B. H. (1997).** "Acoustic interactions of the voice source with the lower vocal tract." *Journal of the Acoustical Society of America*, 101(4), 2234–2243.
   - Theory of epilarynx tube narrowing and source–filter acoustic interaction driven by supraglottal pressure feedback. Incorporated via `epiLoss` at `j=0..3` and glottal flow modulation via `pLoad`.
8. **Flanagan, J. L. (1972).** *Speech Analysis Synthesis and Perception* (2nd ed.). Springer-Verlag, Berlin.
   - Standard textbook on speech acoustics. Basis for circular-piston radiation impedance approximation and area-dependent radiation gain at the lips and nostrils (`aLip`, `fRad`, `lipGain`).

### C. Acoustic Phonetics & Consonants

9. **Stevens, K. N. (1998).** *Acoustic Phonetics*. MIT Press, Cambridge, MA.
   - Physical foundation for consonant generation throughout the engine: aerodynamic turbulence dipoles at constrictions, intraoral pressure buildup and VOT at plosive release, the sublingual cavity (`sibPalCav`) in palatal sibilants, and velar closure place coarticulation conditioned on following vowels (`velA` / `vel` / `velF`).

### D. DSP Filter Design

10. **Linkwitz, S. H. (1976).** "Active Crossover Networks for Noncoincident Drivers." *Journal of the Audio Engineering Society (JAES)*, 24(1), 2–8.
    - Original Linkwitz–Riley topology cascading two 2nd-order Butterworth filters (`Q = 1/√2`) into a 4th-order (24 dB/oct) filter that avoids impulse overshoot and ringing. Adopted in `applyAntiAliasLpf` (added in `v0.1.1`) to suppress aliasing when resampling 44.1 kHz -> 24 kHz without smearing plosive or sibilant transients.

### E. External Evaluation Suite — Development "Ear" (*Not bundled in `kuda.mjs`*)

`kuda.mjs` itself is 100% standalone pure-physics DSP and neither uses nor bundles any neural speech recognition models at runtime. The following ASR models were used strictly offline as an external "ear" to measure character error rate (CER) and detect regressions while tuning articulatory physics:

11. **Yin, Y., Mori, D., & Fujimoto, S. (2023).** "ReazonSpeech: A Free and Massive Corpus for Japanese ASR." *Proceedings of the 29th Annual Meeting of the Association for Natural Language Processing (NLP 2023)*, A5-3.
12. **Tongyi SpeechTeam (2024).** "FunAudioLLM: Voice Understanding and Generation Foundation Models for Natural Interaction Between Humans and LLMs." *arXiv:2407.04051* (SenseVoice-Small).

---

## Related Links

- **Live Demo (X Square Player Card)**: [https://poidowl.github.io/tokiko/](https://poidowl.github.io/tokiko/)
- **Origin Repository**: [poidowl/tsukinami](https://github.com/poidowl/tsukinami) (`kuda` branch and acoustic measurement suite)
- **License**: [MIT License](./LICENSE)
