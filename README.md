# Pauldron Forge

Design a shoulder pad for your miniatures in the browser and download it ready to 3D print.

1. **Pad**: Tacticus, Phobos, Gravis or Terminator (two sizes). Every pad starts blank.
2. **Surface**: scales, studs, hexes, plating, circuitry, heraldic splits and more, plus battle damage.
3. **Upper and lower trim**: pick a shape, then its width, height, inner edge and decoration. Each has extras such as a crest or a centre plate.
4. **Symbols**: over 4,000 to search, letters and numbers in several typefaces, or your own SVG, PNG or JPG. Drag, size and turn them on the pad, raised or carved.
5. **Save & print**: download an STL in millimetres, keep pads in your browser, or share one as a link.

Decoration never touches the gluing face or the hollow, so a pad fits the same however it is decorated.

## Run it

```
npm install
npm run dev
```

`npm test` checks the geometry. `npm run build` writes the finished site to `dist/`. It is a single page with no server behind it, and it works from any folder.

## Put it on GitHub Pages

In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. Every push to `main` then tests, builds and publishes the site.

## How it works

- `src/geometry/surface.ts`: the pad shapes, as smooth measured domes
- `src/geometry/build.ts`: turns a design into one closed solid. All decoration is a height above the dome.
- `src/geometry/patterns.ts`: surface patterns, trim shapes and decoration
- `src/art/`: the symbol library and picture import
- `src/ui/`: the interface
- `e2e/`: scripts that drive the running app in Chrome and take screenshots

## Credits

- Symbols: [game-icons.net](https://game-icons.net) and its artists, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Credit them if you share or sell prints that use them.
- Typefaces: [Fontsource](https://fontsource.org), SIL Open Font License.
- Solid modelling: [Manifold](https://github.com/elalish/manifold). 3D view: [three.js](https://threejs.org).

This is an unofficial fan tool, not connected to or endorsed by Games Workshop.
