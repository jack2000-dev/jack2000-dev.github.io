# jack2000-dev.github.io

Personal portfolio for [jack2000-dev](https://github.com/jack2000-dev) — featuring an interactive liquid surface visual simulated in [Blood](https://github.com/anomalyco/blood) / WebAssembly, portable AI agent skills ([jack2000-dev/skills](https://github.com/jack2000-dev/skills)), and archived reference notes.

## Visual Lab

The hero visual is an animated topographic contour map powered by an exact Marching-Squares engine written in pure safe [Blood](https://github.com/anomalyco/blood) (`wasm-lab/lib.blood`) and compiled to `assets/visual.wasm` (~15.7 KB raw / ~5.2 KB gzipped). JavaScript (`assets/wasm-canvas.js`) allocates the elevation grid and segment buffers in Wasm linear memory via `blood_alloc` and strokes the extracted contours as crisp Retina hairlines on HTML Canvas.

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
