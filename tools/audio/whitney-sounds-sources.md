# Whitney letter sounds — source map

**Voice talent:** Whitney (recording arranged by Jeffrey Sievertson for Read Aloud).  
**Date recorded / received:** 2026-10-27 (evening; email subject “Alphabet pronunciations”).  
**Source file:** `tools/audio/human/whitney-alphabet-pronunciations.m4a` (also `assets/whitney-alphabet-pronunciations.m4a`)  
**Format:** AAC stereo 48 kHz → decoded mono 24 kHz for cuts. Duration ≈ 180.8 s.  
**License:** Created for this app; free to use in Read Aloud. Attribute Whitney as letter-sound voice talent.

## What she recorded

For each letter A–Z she typically said the **letter name** (twice) then the **phoneme/sound** (twice). We cut the **sound** take (preferring the clearer second take) for `audio/human/letters/`. Kokoro still speaks the intro frame (“This is the letter E. It makes the sound…”).

**Q:** She produced a /kw/ (“qua”), not the letter name “cue” and not “qu” as a digraph label — matches the teaching rule (Q = /kw/).

## Per-letter cut points (seconds on the source take)

| Letter | Start–end (s) | Phoneme | Notes |
|---|---|---|---|
| A | 5.97–6.64 | /æ/ | vowel, centred ~400 ms |
| B | 14.40–14.70 | /b/ | stop |
| C | 21.55–21.78 | /k/ | = K |
| D | 28.70–28.95 | /d/ | stop |
| E | 35.20–35.48 | /ɛ/ | short take, lengthened |
| F | 41.90–42.42 | /f/ | hiss, noise-extended |
| G | 48.72–49.10 | /g/ | stop |
| H | 53.68–54.08 | /h/ | breath, extended |
| I | 61.94–62.22 | /ɪ/ | short take, lengthened |
| J | 71.88–72.20 | /dʒ/ | affricate |
| K | 77.96–78.35 | /k/ | stop |
| L | 83.70–84.08 | /l/ | lengthened |
| M | 89.36–89.70 | /m/ | lengthened |
| N | 94.90–95.68 | /n/ | trimmed/lengthened |
| O | 106.23–107.12 | /ɑ/~/oʊ/ | vowel, centred |
| P | 117.80–118.18 | /p/ | stop (“pa”) |
| Q | 123.22–123.70 | /kw/ | “qua” |
| R | 128.60–129.00 | /ɹ/ | lengthened |
| S | 134.32–134.85 | /s/ | hiss, noise-extended |
| T | 140.52–140.92 | /t/ | stop |
| U | 149.42–150.11 | /ʌ/ | vowel, centred |
| V | 155.35–155.95 | /v/ | lengthened |
| W | 161.22–161.65 | /w/ | glide |
| X | 167.08–167.78 | /ks/ | fricative cluster |
| Y | 173.32–173.98 | /j/ | glide |
| Z | 179.55–180.10 | /z/ | lengthened |

## Gaps

None — all 26 letters have a usable Whitney phoneme take. (Older Wikimedia clips are no longer wired through `clips.json`.)

## Build

`tools/audio/human.py` → `make_letter()` → `phonics.finish_letter()` (−16 dB RMS + pads) → `audio/human/letters/<l>-<hash>.mp3`.


# Letter-pair, blend, ending and silent-e sounds (v27, 2026-12-06)

Source: `tools/audio/human/whitney-phonics-sounds-2026-12-06.m4a` (Whitney, about 6 min, received 2026-12-06 via Jeffrey; 28 items in script order, each announced aloud, then sound, sound, word, often in two sets).
Cut by `tools/audio/whitney_patterns.py` from `tools/audio/whitney-patterns-cuts.json` (times below are source seconds). I used the **last repetition of the sound before the word**.
Finish is the same as the letters: 4 ms fade-in, 30 ms squared fade-out, −16 dB RMS (peak limit 0.97), 40 ms lead pad, 100 ms tail pad, MP3 mono 24 kHz 48 kbps. File name `audio/human/patterns/<id>-<hash8>.mp3`.
Items 1, 2, 14, 15, 18 and 20 have a voiced "uh" after the consonant in her take; the default keeps it as she said it, and `endNoSchwa` is an alternative cut. Items still to be confirmed by ear are listed in `/workspace/audits/read-aloud/v27-PACKET.md`.

| # | Item | id | Source start–end (s) | Clip (s) | File |
|---|---|---|---|---|---|
| 1 | SH | sh | 12.26–12.81 (no-uh variant ends 12.50) | 0.55 | `human/patterns/sh-e8630f73.mp3` |
| 2 | CH | ch | 22.39–22.95 (no-uh variant ends 22.59) | 0.56 | `human/patterns/ch-7021e2fc.mp3` |
| 3 | TH (voiceless) | th | 38.57–38.89 | 0.32 | `human/patterns/th-89d6dfb3.mp3` |
| 4 | TH (voiced) | th-voiced | 50.79–51.22 | 0.43 | `human/patterns/th-voiced-a33f14ed.mp3` |
| 5 | WH | wh | 62.97–63.30 | 0.33 | `human/patterns/wh-e39e3ffe.mp3` |
| 6 | NG | ng | 73.56–74.42 | 0.86 | `human/patterns/ng-1429321f.mp3` |
| 7 | ST | st | 88.73–89.14 | 0.41 | `human/patterns/st-8566683c.mp3` |
| 8 | NT | nt | 97.41–98.12 | 0.71 | `human/patterns/nt-b52834c0.mp3` |
| 9 | ND | nd | 107.33–108.42 | 1.09 | `human/patterns/nd-a8dd3fd6.mp3` |
| 10 | MP | mp | 115.48–116.09 | 0.61 | `human/patterns/mp-47cc05b5.mp3` |
| 11 | NK | nk | 126.35–126.91 | 0.56 | `human/patterns/nk-5a767786.mp3` |
| 12 | LK | lk | 135.30–135.82 | 0.52 | `human/patterns/lk-41895e48.mp3` |
| 13 | LP | lp | — | — | **missing** (no take on the recording); keeps `patterns/lp-ad6df97e.mp3` |
| 14 | PL | pl | 151.82–152.24 (no-uh variant ends 151.98) | 0.42 | `human/patterns/pl-6a6f723e.mp3` |
| 15 | TR | tr | 164.70–165.08 (no-uh variant ends 164.87) | 0.38 | `human/patterns/tr-5341f0db.mp3` |
| 16 | DR | dr | 173.97–174.31 | 0.34 | `human/patterns/dr-efce238b.mp3` |
| 17 | FL | fl | 184.07–184.39 | 0.32 | `human/patterns/fl-533954dc.mp3` |
| 18 | SL | sl | 193.09–193.55 (no-uh variant ends 193.31) | 0.46 | `human/patterns/sl-a28873f8.mp3` |
| 19 | GR | gr | 201.92–202.27 | 0.35 | `human/patterns/gr-7d8857cb.mp3` |
| 20 | STR | str | 216.78–217.39 (no-uh variant ends 217.11) | 0.61 | `human/patterns/str-d2fff424.mp3` |
| 21 | -ES (iz) | es | 230.48–230.98 | 0.50 | `human/patterns/es-81ed598e.mp3` |
| 22 | -ED (id) | ed-id | 243.42–243.95 | 0.53 | `human/patterns/ed-id-02aa5334.mp3` |
| 23 | -ING | ing | 251.93–252.53 | 0.60 | `human/patterns/ing-87c10510.mp3` |
| 24 | A-E (long a) | a-e | 271.58–272.25 | 0.67 | `human/patterns/a-e-85a0bf08.mp3` |
| 25 | I-E (long i) | i-e | 286.03–286.78 | 0.75 | `human/patterns/i-e-ce49278e.mp3` |
| 26 | O-E (long o) | o-e | 301.22–302.32 | 1.10 | `human/patterns/o-e-680fa3b8.mp3` |
| 27 | U-E (long u) | u-e | 339.22–340.55 | 1.33 | `human/patterns/u-e-67da477f.mp3` |
| 28 | E-E (long e) | e-e | 348.82–349.85 | 1.03 | `human/patterns/e-e-008711a1.mp3` |

The wh sound clip is wired to `patterns/wh` only; the hint "wuh" stays her letter W.
