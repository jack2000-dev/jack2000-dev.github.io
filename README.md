# jack2000-dev.github.io

Personal portfolio for [jack2000-dev](https://github.com/jack2000-dev) — featuring an interactive liquid surface visual simulated in [Blood](https://github.com/anomalyco/blood) / WebAssembly, portable AI agent skills ([jack2000-dev/skills](https://github.com/jack2000-dev/skills)), and archived reference notes.

## Visual Lab

The hero visual is a viscous alien slime/lava metaball simulation with domain-warped organic contours, swirling plasma veins, analytic surface normals, and glossy specular shading — written in pure safe [Blood](https://github.com/anomalyco/blood) (`wasm-lab/lib.blood`) and compiled to `assets/visual.wasm` (~13.8 KB raw / ~5.6 KB gzipped). JavaScript (`assets/wasm-canvas.js`) manages the blob and RGBA buffers in Wasm linear memory via `blood_alloc` and blits each frame smoothly onto HTML Canvas.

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
