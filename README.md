# Pauldron Forge

Design a shoulder pad for your miniatures in the browser and download it ready to 3D print.

1. **Pad**: Tacticus, Phobos, Gravis or Terminator (two sizes). Every pad starts blank, with the kit parts' shallow notches in the back edge (you can switch them off). Start from one of 45 ready-made chapters and legions in their own colours, or roll a random pad.
2. **Surface**: scales, studs, hexes, plating, circuitry, heraldic splits and more, plus battle damage.
3. **Upper and lower trim**: pick a shape, then its width, height, inner edge and decoration. Rivets, runes, links and teeth are always whole: the spacing stretches to fit. On Gravis and Terminator pads the upper trim is one even strip that starts level with the clearance step. Two trims of the same shape join on a diagonal at the corners, like a picture frame; or choose which one owns the corners. Each has extras such as a crest or a centre plate.
4. **Symbols**: over 4,000 to search, letters and numbers in several typefaces, or your own SVG, PNG or JPG. Drag, size and turn them on the pad, raised or carved. Middle lines show while you drag, and symbols snap to them (hold Alt to stop that). Drag them in the list, or use its arrows, to choose which lies on top.
5. **Accessories**: 79 small sculpts to lay on the pad, such as skulls, purity seals, blades, books, ammunition and trophies. Chains, belts and garlands run right across it, bolted on or wrapped round the edge. Hard objects keep their shape and soft ones bend round the pad, and you can switch either. You can also bring your own STL, OBJ, 3MF or GLB model.
6. **Paint preview**: colour the panel, its pattern, the trims, symbols, rivets and accessories, matt or metallic. Colours are saved with the pad but never printed.
7. **Save & print**: download an STL in millimetres, keep pads in your browser, or share one as a link.

Decoration never touches the gluing face, its notches or the hollow, so a pad fits the same however it is decorated.

## Run it

```
npm install
npm run dev
```

`npm test` checks the geometry. `npm run build` writes the finished site to `dist/`. It is a single page with no server behind it, and it works from any folder.

## Put it on GitHub Pages

In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. Every push to `main` then tests, builds and publishes the site. On a free GitHub account the repository has to be public.

If the **deploy** job fails with "GitHub Pages is switched off", that setting is missing: change it, then choose **Re-run failed jobs** on the Actions tab.

## How it works

- `src/geometry/surface.ts`: the pad shapes, as smooth measured domes
- `src/geometry/build.ts`: turns a design into one closed solid. All decoration is a height above the dome.
- `src/geometry/patterns.ts`: surface patterns, trim shapes and decoration
- `src/geometry/worn.ts`: accessories. Each is shown as its own mesh resting on the pad, so moving one is quick; they are only joined to the pad when you download.
- `src/art/`: the symbol and accessory libraries, and picture and model import
- `src/ui/`: the interface
- `tools/gear/`: the scripts that sculpt the accessories (`python bake.py` rebuilds them, thickening anything too thin for a resin printer at its normal size)
- `e2e/`: scripts that drive the running app in Chrome and take screenshots

## Credits

- Symbols: [game-icons.net](https://game-icons.net) and its artists, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Credit them if you share or sell prints that use them.
- Chapter symbols (`src/art/chapters.json`): adapted from [Certseeds/wh40k-icon](https://github.com/Certseeds/wh40k-icon) (drawings by shitake, farvig and 夜行漫记) and game-icons.net, licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), so not for selling prints. Every line and gap was widened for resin printing. The "redrawn from written descriptions" group is this project's own interpretation, not official artwork. `tools/chapters` rebuilds the file.
- Chapter names and badges are trademarks of Games Workshop. This is an unofficial fan project.
- Accessories (`src/assets/gear`): sculpted for this project.
- Typefaces: [Fontsource](https://fontsource.org), SIL Open Font License.
- Solid modelling: [Manifold](https://github.com/elalish/manifold). 3D view: [three.js](https://threejs.org).

This is an unofficial fan tool, not connected to or endorsed by Games Workshop.
