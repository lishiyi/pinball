# External MP3 BGM Assets (`public/audio/`)

Optional high-quality MP3 BGM tracks for all 4 dungeon tables. When an MP3 file is present and returns HTTP `200`, `AudioEngine` decodes and seamlessly crossfades into it (`activeBgmSource = 'file'`). When absent (`404`) or unable to decode, the engine silently caches the miss for the current session and continues using the built-in 4-voice procedural Web Audio synthesizer (`activeBgmSource = 'procedural'`).

## File Specification

- **Format**: MP3 (CBR/ABR `128 kbps`, `44.1 kHz`, Stereo)
- **Loudness**: Normalized to `-14 LUFS` integrated (true peak `<= -1.0 dBTP`)
- **SW Caching**: Never included in first-paint blocking precache; cached lazily at runtime on HTTP `200` only (HTTP `206` partial responses and `404` responses are skipped).

## 4-Table 32-Bar Loop Table

| File | Table | BPM | Exact 32-Bar Loop Duration | `loopStart` | `loopEnd` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `table1.mp3` | 台 1 · 荧光蘑菇林窟 | 118 | `65.08s` | `0.026s` | `65.08s` |
| `table2.mp3` | 台 2 · 糖果水晶矿洞 | 124 | `61.94s` | `0.026s` | `61.94s` |
| `table3.mp3` | 台 3 · 星光古堡遗迹 | 130 | `59.08s` | `0.026s` | `59.08s` |
| `table4.mp3` | 台 4 · 熔岩锻炉 | 134 | `57.31s` | `0.026s` | `57.31s` |

## `loopStart` / `loopEnd` Padding Trim Notes

- Standard MP3 encoders (e.g., LAME) prepend ~1152 samples (`~26ms` at 44.1 kHz) of encoder delay at the beginning and append trailing zero-padding at the end of the file.
- `src/platform/bgmManifest.ts` configures `loopStart: 0.026` and exact 32-bar `loopEnd` timestamps so Web Audio's `AudioBufferSourceNode` loops sample-accurately without audible gaps or clicks.
- When exporting new masters, verify zero-crossing alignment at `loopStart` and `loopEnd`, and adjust the per-track `loopStart` / `loopEnd` / `gain` values in `src/platform/bgmManifest.ts` if a different encoder padding is used.
