# jack2000-dev.github.io

Personal portfolio for [jack2000-dev](https://github.com/jack2000-dev) — featuring an interactive liquid surface visual simulated in [Blood](https://github.com/anomalyco/blood) / WebAssembly, portable AI agent skills ([jack2000-dev/skills](https://github.com/jack2000-dev/skills)), and archived reference notes.

## Visual Lab

The hero visual is an interactive glowing ASCII pixel-art Christmas tree under falling parallax snow, simulated by a pure safe [Blood](https://github.com/anomalyco/blood) → WebAssembly engine (`wasm-lab/lib.blood`, compiled to `assets/visual.wasm` — ~16.4 KB raw / ~6.1 KB gzipped). JavaScript (`assets/wasm-canvas.js`) allocates the character, style, glow, and snow buffers in Wasm linear memory via `blood_alloc` and renders crisp `JetBrains Mono` glyphs with selective bloom onto HTML Canvas.

### Rebuild `assets/visual.wasm`

Requires Blood (`~/.blood/bin/blood`) and LLVM's `wasm-ld` (e.g. `brew install lld` on macOS):

```sh
./wasm-lab/build.sh
```

Run Blood unit tests and lints:

```sh
cd wasm-lab
blood test
blood lint
```

## Local Preview

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>.

## License

[jack2000-dev.github.io](https://jack2000-dev.github.io/) © 2026 by [jack2000-dev](https://github.com/jack2000-dev) is licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
