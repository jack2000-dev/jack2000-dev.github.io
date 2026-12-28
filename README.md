# jack2000-dev.github.io

Personal portfolio for [jack2000-dev](https://github.com/jack2000-dev) — featuring an interactive liquid surface visual simulated in [Blood](https://github.com/anomalyco/blood) / WebAssembly, portable AI agent skills ([jack2000-dev/skills](https://github.com/jack2000-dev/skills)), and archived reference notes.

## Visual Lab

The hero visual is a Tensura-inspired Rimuru anime slime powered by a pure safe [Blood](https://github.com/anomalyco/blood) → WebAssembly 24-vertex soft-body spring-ring physics engine (`wasm-lab/lib.blood`, compiled to `assets/visual.wasm` — ~12.2 KB raw / ~5.5 KB gzipped) paired with a native Retina vector Canvas 2D renderer (`assets/wasm-canvas.js`). It features a sloshing inner fluid core, translucent ice-blue membrane, tilted white anime shine ovals, sleek thin curved eyes, drifting magicules, and anime sky/starlight backdrops.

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
