# Dotty Daily 03 / Candy Apple Gravity

English · [日本語](README.ja.md)

[![A strip of red candy lifts off the apple and starts to orbit](media/preview.gif)](media/demo.mp4)

**[Watch 24 seconds](media/demo.mp4)** · [Run locally](#run-locally) · [Studio notebook](process/README.md) · [References](process/sources.md)

What if the apple in Newton’s story had enough gravity to hold its own candy shell in orbit?

Tap the same spot twice. Look for a crack that stays on the apple after the first tap. Follow the curved piece that comes loose on the next one. As the apple turns green, the red moves into the space around it.

## Try it

| Control | What to try |
| --- | --- |
| **Float** | Tap the shell, trace the edge of a crack, then drag the stick. Watch which pieces keep drifting. |
| **Orbit** | Trace an arc around the apple to gather a belt. Flick one shard against the flow to send a ripple through it. Flick up or down to spread the belt out again. |
| **Gravity** | Bring the table back. After the orbit, let the pieces settle and choose **Float again** to keep them or **New apple** to start over. |

For a first look, select **Watch an orbit** before the first tap. Press **G** to cycle through the three fields. Use the colour control to pair five coatings with three apple colours. Try a clear shell at night, then follow a single turning piece of dichroic candy.

Tap the sun for sunset and the moon for sunrise. Tap again mid-transition to reverse the light. The sky keeps moving while the fruit is paused.

![Sunset, moonlight and sunrise in the same orbit](media/sky.jpg)

## Follow a shard through the code

| Question | Where to start |
| --- | --- |
| Why does a crack sometimes stay closed? | [Local thickness and adhesion](days/2026-12-24-ringo-ame/facet/bond.js) · [Damage from previous taps](days/2026-12-24-ringo-ame/facet/progress.js) · [Impact timing](days/2026-12-24-ringo-ame/facet/impact-time.js) |
| Where does the rim catch the light? | [Cut edges](days/2026-12-24-ringo-ame/facet/trace.js) · [Refraction through overlapping shards](days/2026-12-24-ringo-ame/facet/optics.js) · [Light on the peel](days/2026-12-24-ringo-ame/facet/peel-light.js) |
| How does a finger set the tilt of the ring? | [Arc gesture](days/2026-12-24-ringo-ame/facet/arc.js) · [Orbit steering](days/2026-12-24-ringo-ame/facet/orbits.js) · [After a collision](days/2026-12-24-ringo-ame/facet/orbit-contact.js) |
| How does the window turn into sky? | [Disappearing floor](days/2026-12-24-ringo-ame/facet/stage.js) · [Sun and reflections](days/2026-12-24-ringo-ame/facet/colors/orbit-lights.js) |
| Why does the base sound different from the shoulder? | [Contact location and thickness](days/2026-12-24-ringo-ame/facet/fracture-sound.js) · [Mixing](days/2026-12-24-ringo-ame/facet/sound-mix.js) |

Three.js r187 and TSL draw the scene. Rapier handles rigid bodies and contacts. The moving field steers pieces toward stable orbits and lets fast pieces escape. Its reach and the speed of the orbit are artistic choices. [See how the model changed](process/README.md).

## Run locally

Use Node.js 22.12+ and npm. From the repository root, run

~~~sh
npm ci
npm run build
npm run preview
~~~

Open the local URL printed by Vite. The first view is a green apple coated in ruby sugar. Append `?belt=1` to begin in orbit, `?apple=red&candy=film&belt=1` for dichroic candy over a red apple, or `?lang=en` to select English. The interface supports ten languages.

The renderer starts with WebGPU and tries WebGL 2 if initialisation fails. The [recording](media/demo.mp4) plays if live rendering is unavailable. It is 720 × 720 at 30 fps. Live frame times depend on the GPU, viewport and number of pieces.

### Reproduce the checks

With Chrome installed, run these commands separately after the build.

| Command | What it checks |
| --- | --- |
| `npm test` | Local documentation links, dependency notices, the staged HTML, seven points in the 24-second sequence, the Source link and video fallback |
| `npm run test:gravity` | 118 pieces, 24 switches at sunset and sunrise, 1,200 fixed samples at 1280 × 840 |
| `npm run test:live` | 17 button presses during live playback at 1920 × 1080, ending with all 118 pieces on the table |

The fixed sequence uses a 60 Hz clock. The live check exercises input and landing. [Test conditions and results](process/checks.md) explain how to read the measurements.

### Project layout

[The scene](days/2026-12-24-ringo-ame/facet/main.js) imports the [fruit](days/2026-12-24-ringo-ame/fruit/shape.js), [sugar coating](days/2026-12-24-ringo-ame/coated/pool.js), [distance field](days/2026-12-24-ringo-ame/layers/field.js) and [shared renderer](shared/runtime.js). Keep those directories together. [The build](build.mjs) includes [the Source link and fallback player](studio.html) and writes `dist/`. After editing the scene, run `node build.mjs --stage` to refresh the tracked `index.html`.

## Making of

[![Storyboards from 24 and 28 December. A glint on the apple becomes a belt of orbiting candy](media/studies/two-endings.jpg)](process/README.md)

In the board on the left, a red glint crosses the peel as a piece leaves the frame. Four days later, on the right, that piece comes back around the apple.

[Dotty](https://x.com/dotty_yoso_neko) chose the subject, checked the shape and fracture against real candy and made the apple’s own pull the centre of the work. Sol created the first concept paintings with an image generation tool. OpenAI Codex helped implement, test and record the piece.

**[Sixteen frames from first idea to finished work](process/README.md)** · [Seven conversations with Dotty](process/conversations.md) · [Two orbits with the same 79 pieces](media/studies/orbit-study.mp4)

[MIT for the original code](LICENSE) · [Third-party licences, sounds and image credits](licenses/README.md) · [Observation sources](process/sources.md)
