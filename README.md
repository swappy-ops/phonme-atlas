# Kept · a life in 38,469 artifacts

Interactive data portrait of `D:\phonme`, built 2026-12-25.

## Where this sits

This is the quantitative companion to the archive, not its front door. The canonical entry point is [PHONEDATA-paper-room](https://swappy-ops.github.io/PHONEDATA-paper-room/) (evidence wall, examination table, timeline, catalogue, Evidence orbits); the full [COGNITION v5 document](https://swappy-ops.github.io/PHONEDATA/cognition-v5/) is hosted in PHONEDATA. `swappy-ops/Obsidian` is a private vault feeding these surfaces.

Open `index.html` in a browser (Brave/Chrome). No build step. Fonts load from Google Fonts; all data, drawing code and source CSVs are local.

## Layers
- **The field**: 38,469 artifacts + 105,685 chat messages as dated motes in 8 channel bands.
- **Seismograph**: log-scale daily density per channel.
- **The hours**: 24-hour radial clock of message activity, filterable by person.
- **The web**: force graph of people and spans, edge weight = messages during that span; draggable.
- **Spans & pin drops**: 9 named stretches + 22 dated beats; hover a beat to sync the crosshair.
- **The writing**: 343 dated writing entries as length-coded bars + 66 titled pieces with tags.
- **The voices**: searchable transcripts of the 10,430 WhatsApp voice notes, decoded locally on the RX 6600 with Whisper Hindi2Hinglish, plotted on the same time axis with audio playback. Regenerate `voices.js` with `python build-voices.py` as `../voice-transcripts/transcripts.jsonl` grows.
- **The lexicon**: phyllotaxis word field built live from `voices.js`, sized by frequency, coloured by year first heard, threaded by co-occurrence; hover syncs the crosshair, click filters the voice notes.
- **Where the record breaks**: explicit data gaps.
- **Play**: sweeps one synced crosshair across the whole instrument in time.

## Companion portrait
`atlas.html` is a separate structural portrait of the same data: 36 months as an interactive isometric totem of proof sheets, plus a radial loom and catalog-drawer view, with a month excavation tray and day ruler. Reads the same `data.js` and `voices.js`.

## Regenerate
`node harvest.js` reads `sources/` (manifests, daybook CSV, two writing exports) plus the chat exports under `D:\phonme`, and writes `data.js` and `events.csv`.

## Provenance
Every visual value comes from `D:\phonme` files, chat timestamps, merged writing exports, OCR passes or vault notes. Curated beats and spans carry their source in the UI. Assistant-memory-only claims are not used in this site.

## Published pages
- `index.html` — Kept · a life in 38,469 artifacts (field, seismograph, hours, web, spans, writing, voices, lexicon, gaps)
- `atlas.html` — Kept · the archive as an object (isometric month totem, loom, catalog drawers, excavation tray)
- `voice-transcripts/control.html` — Tape deck (static preview here; live telemetry requires `python control.py` locally with `transcripts.jsonl`)
- `voice-transcripts/dossier.html` — The Ear · local Hinglish transcription bench report

All voice search on this published site reads the bundled `voices.js` (a growing subset of the 10,430 local notes). The original audio files stay on the local machine; audio playback controls appear only when opening `index.html` or `atlas.html` from disk.
