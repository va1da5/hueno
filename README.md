# Hueno

> **Disclaimer**: This was mostly made with Claude Code.

Paint by numbers from any photo, with the paints you own. See [docs/DESIGN.md](docs/DESIGN.md).

```sh
pnpm install
pnpm dev     # app
pnpm test    # pipeline tests (node --test)
pnpm build
```

Image processing runs in a Web Worker (`src/pipeline/`); rendering is in `src/render.ts`.

License: MIT for this code. Color mixing uses [Mixbox](https://github.com/scrtwpns/mixbox), which is CC BY-NC 4.0, so the app as a whole is for non-commercial use. Sample photos: see [public/samples/CREDITS.md](public/samples/CREDITS.md).
