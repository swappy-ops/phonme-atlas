# Local voice transcription · RX 6600 Vulkan

The 10,430 WhatsApp PTT/AUD voice notes (75.95 h audio, 1.02 GB) are being decoded locally, one resumable batch at a time. Nothing leaves this PC.

## Stack
- `bin/whisper-server.exe` from `fahrim/whisper-vulkan-win` release `engine-vulkan-b5454-static` (SHA256 `105b03c51d38583b333c7f116c5c12e8ce72c443f3a614204425f617e9ecbdde`), Vulkan0 on AMD Radeon RX 6600.
- Production model: `models/ggml-hindi2hinglish-prime.bin` (1,177,039,883 bytes), GGML conversion of `Oriserve/Whisper-Hindi2Hinglish-Prime` (large-v3 fine-tuned for noisy Indian Hinglish, outputs Roman Latin directly). Source: `https://huggingface.co/curiophile/whisper-hindi2hinglish-ggml`.
- VAD: `models/ggml-silero-v5.1.2.bin` from `ggml-org/silero-v5.1.2`.
- Other tested models kept in `models/`: `ggml-apex-hinglish-q8_0.bin` (turbo architecture, fast but loops on very short clips), `ggml-large-v3.bin` (q8_0 stock, 3.09 GB), `ggml-large-v3-q5_0.bin`, `ggml-large-v3-turbo-q5_0.bin`.

## Why Prime
Stock Whisper large-v3 auto-detect misfires on 1-5 s Hinglish clips (Vietnamese, Telugu, Tagalog, Bengali), and a protest-specific initial prompt contaminates everyday notes with protest words. Prime is fine-tuned for Hindi/English/Hinglish code-switching and noisy Indian audio, and writes Roman Hinglish natively, so no prompt is needed. Fixed `-l hi`, temperature 0 with no fallback, Silero VAD, 0.25 s padding on clips shorter than 10 s, greedy `-p 1`.

## Run (dual servers is fastest on one RX 6600)
Measured on the same 40 clips: 2 Prime servers `-t 4 -p 1` = 30.8 notes/min; 4 Prime servers `-t 3 -p 1` = 17.4 notes/min (GPU context contention). Start two local servers on ports 8812 and 8813:

```
& '.\bin\whisper-server.exe' --model '.\models\ggml-hindi2hinglish-prime.bin' --vad --vad-model '.\models\ggml-silero-v5.1.2.bin' -l hi -t 4 -p 1 --host 127.0.0.1 --port 8812
```

Then:

```
python transcribe_parallel.py --ports 8812,8813 --order recent --out transcripts.jsonl
```

`transcripts.jsonl` is resumable by filename. Each record has `date`, `file`, `name`, `seconds`, `text`, `language`, `confidence`, `repeat`, `model`.

## Website link
`python ../life-timeline/build-voices.py` converts `transcripts.jsonl` into `../life-timeline/voices.js`, which powers the searchable "The voices" and "The lexicon" sections of the life-timeline site (same time axis, audio playback).

## Live deck and bench report
`python control.py` serves `http://127.0.0.1:8899/` with `control.html` (live reel counter, notes/min, ETA, Vulkan port lamps, search + original audio playback, daily trace, copyable commands and a `voices.js` sync button) and `dossier.html` (the measurement sheet: decoder flags, model provenance, benchmarks, dead ends, field notes). Both read `transcripts.jsonl` live; nothing leaves the machine.
