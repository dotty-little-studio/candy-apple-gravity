# Dotty Daily 03 / Candy Apple Gravity

English · [日本語](README.ja.md)

[![A ruby shell breaks into curved pieces that orbit a green apple](media/preview.gif)](media/demo.mp4)

**[Watch the 24-second recording](media/demo.mp4)** · [Run the interactive piece locally](#run-locally) · [Inside the studio](process/README.md)

What if an apple had enough gravity to keep its own candy shell in orbit?

Tap the red sugar. A patch of green appears underneath, and a curved sliver drifts away. Follow it around the apple as the sun sets on the left and rises on the right.

## Try it

1. Tap the shell, then tap the crack again or trace its edge. Drag the stick to move the apple.
2. Choose **Orbit** and trace an arc around the fruit. Flick a piece against the current. Or choose **Watch an orbit** to see the strokes play out.
3. Tap the sun, wait for night, then tap the moon. You can pause the apple while the light changes.
4. Choose **Gravity** to drop the pieces onto the table. Try a different coating with the colour control.

![Sunset, moonlight and sunrise in a single orbit](media/sky.jpg)

## Where to look in the code

| What happens | Start here |
|---|---|
| A crack spreads while the next piece still clings to the apple | [Connections](days/2026-12-24-ringo-ame/facet/bond.js) · [Accumulated damage](days/2026-12-24-ringo-ame/facet/progress.js) |
| A curved edge catches the light | [Cut geometry](days/2026-12-24-ringo-ame/facet/trace.js) · [Refraction](days/2026-12-24-ringo-ame/facet/optics.js) |
| Some pieces turn back and others escape | [Gesture](days/2026-12-24-ringo-ame/facet/arc.js) · [Gravity field](days/2026-12-24-ringo-ame/facet/orbits.js) · [Collisions](days/2026-12-24-ringo-ame/facet/orbit-contact.js) |
| A shard changes colour as it turns | [Coatings](days/2026-12-24-ringo-ame/facet/colors/pigment.js) · [Light cycle](days/2026-12-24-ringo-ame/facet/colors/orbit-lights.js) |
| A tap near the base sounds different | [Impact selection](days/2026-12-24-ringo-ame/facet/fracture-sound.js) · [Mixer](days/2026-12-24-ringo-ame/facet/sound-mix.js) |

## Run locally

Use Node.js 22.12+ and npm. From the repository root:

~~~sh
npm ci
npm run build
npm run preview
~~~

Open the local URL printed by Vite. Add `?belt=1` to start in orbit, or `?apple=red&candy=film&belt=1` to see a thin-film coating over a red apple. Use `?lang=en` for English.

The renderer starts with WebGPU and attempts WebGL 2 on initialization failure. A [720p recording](media/demo.mp4) is available if live rendering fails. The recording is 30 fps. Live performance depends on the GPU, window size and number of pieces.

The scene lives in [days](days/2026-12-24-ringo-ame/facet/main.js), with the renderer in [shared](shared/runtime.js). [build.mjs](build.mjs) bundles the scene and [studio.html](studio.html) into `dist/`. Run `node build.mjs --stage` to refresh the tracked entry page after editing. With Chrome installed, `npm test` checks the build, replays the sequence and tests the recording fallback.

## Making of

Dotty chose the subject, challenged the early shape and fracture studies, and proposed giving the apple its own gravity. AI assistants helped with concept images, code, tests and capture. The first attempts missed the flattened pool of sugar underneath the fruit. [See the observations, experiments and credits](process/README.md).

By [Dotty](https://x.com/dotty_yoso_neko) · [MIT for original code](LICENSE) · [Third-party notices and media](licenses/README.md)
