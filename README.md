# No-BS BG Remover

A local, browser-based manual background removal tool built with React, TypeScript, and Vite. Images are decoded and edited entirely on your device.

## Features

- **Image Input**: Browse files, drag and drop, or paste from the clipboard (`PNG`, `JPG`, `WEBP`, `SVG`).
- **Erase & Restore Brushes**: Pixel-level manual erasing and lossless restoration with adjustable brush size (down to `1px`) and edge softness.
- **Color Drop**: Contiguous flood-erase tool with tolerance and edge feather controls.
- **Smooth Brush**: Evens out border pixels and reduces light background fringes without modifying transparent pixels.
- **Crop**: Freeform or locked aspect-ratio cropping (`Original`, `1:1`, `4:3`, `16:9`).
- **Canvas Navigation**: Cursor-anchored wheel zoom up to single-pixel scale, middle-mouse panning, and a Grid / Black backdrop toggle for spotting edge residue.
- **Export**: Full-resolution transparent PNG download.

## Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```
