# jack2000-dev.github.io

Personal portfolio for [jack2000-dev](https://github.com/jack2000-dev) — featuring an interactive liquid surface visual simulated in [Blood](https://github.com/anomalyco/blood) / WebAssembly, portable AI agent skills ([jack2000-dev/skills](https://github.com/jack2000-dev/skills)), and archived reference notes.

## Visual Lab

The hero visual is a Tensura-inspired cel-shaded anime slime rendered at crisp `850×340` with uniform G-pen ink lineart (analytic field gradients), thin tapered eyes, soft-body spring lobes, bouncy mini-slime droplets, drifting magicule sparkles, and anime sky/starlight backdrops — written in pure safe [Blood](https://github.com/anomalyco/blood) (`wasm-lab/lib.blood`) and compiled to `assets/visual.wasm` (~25.4 KB raw / ~10.3 KB gzipped). JavaScript (`assets/wasm-canvas.js`) manages the simulation state and RGBA buffer in Wasm linear memory via `blood_alloc` and draws each frame smoothly onto HTML Canvas.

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
