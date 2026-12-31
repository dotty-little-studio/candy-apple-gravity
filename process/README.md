# Where did the red go?

English · [日本語](README.ja.md) · [Run the piece](../README.md) · [Source log](sources.md)

Dotty’s first direction was to break a red candy apple in weightlessness, in a white space lit by the sun. The question that shaped the rest of the piece came later. If the apple itself could attract the candy, what would happen to the red as you stripped it away?

## 1 · Start underneath the apple

| Fruit study 02 | First base | Revised base |
| --- | --- | --- |
| ![Green apple with its stem](../media/studies/fruit.jpg) | ![Candy following the lobes of the fruit](../media/studies/first-base.jpg) | ![A flat pool with a rounded red lip](../media/studies/pooled-base.jpg) |

We modelled the stem first, even though a wooden stick would replace it. Removing it gave us a believable recess for the stick. Dotty chose [the second fruit study](../days/2026-12-24-ringo-ame/fruit/shape.js) and kept its profile through the following experiments.

The original underside looked like a red apple. The missing detail was the sheet of sugar that had set against a flat surface. In the [underside footage at 4:28](https://www.youtube.com/watch?v=m9WDuniAJ58&t=268s), look for a dark rolled edge and a narrow reflection just inside it. We reshaped [the coating alone](../days/2026-12-24-ringo-ame/coated/pool.js). The centre is partly obscured in the reference, so the curve there is an estimate. These are renders from the modelling studies, seen from slightly different angles.

## 2 · A crack can stay put

![A first strike, a lifting edge and a curved piece leaving the apple](../media/studies/fracture.jpg)

Frames 26, 54 and 90 from the [30 fps recording](../media/demo.mp4). The first stroke starts at 0.8 seconds. Look just below the centre of the apple.

Cutting a candy apple produced plenty of little chips beside the knife. Using that as the model for every tap made the shell crumble too readily. A [hollow sugar balloon](https://www.youtube.com/watch?v=KZF0HMISi78&t=46s) showed us how a piece might keep its curvature. The fruit underneath our shell adds support. [Local adhesion](../days/2026-12-24-ringo-ame/facet/bond.js) accounts for thickness, free edges and existing cracks, so a second tap can release a larger sheet.

We tried the pieces on a tabletop before letting them float. Contact, bounce and the final resting position made it easier to spot a sheet that passed through its neighbour. The [brief slowdown](../days/2026-12-24-ringo-ame/facet/impact-time.js) follows the strike and separation. The launch impulse stays the same.

## 3 · Let the apple move the belt

Follow a shard that slips behind the fruit at about 10 seconds. In **Orbit**, a finger arc sets a plane for the pieces. The [field](../days/2026-12-24-ringo-ame/facet/orbits.js) weakens between 2.68 and 4.36 fruit radii. Move the apple quickly and some pieces fall behind. Flick one against the belt and the [collision response](../days/2026-12-24-ringo-ame/facet/orbit-contact.js) refits the path from the outgoing velocity.

Two storyboard endings survived in the interaction. You can pull the scattered orbits into a belt, then break it open again. Steering and the finite reach of the field make this possible on a human timescale.

## 4 · Bring the window back

![A low sun fades and window light reaches the returning table](../media/studies/return.jpg)

The sun used to disappear the instant the gravity button was pressed. In a rapid reversal the floor could still be visible while the light across it flipped direction. We tied [the sky and glass reflections](../days/2026-12-24-ringo-ame/facet/colors/orbit-lights.js) to [the visible floor](../days/2026-12-24-ringo-ame/facet/stage.js). These are frames 516, 524 and 532 of the [118-piece test](checks.md). The table keeps the same window throughout.

To hear the landing, listen for the dry tap as the tip of the stick hits first, followed by a lower sound when the fruit rolls over. [The sound notes](sources.md#sound) describe which sounds we could observe and which we inferred.

## Who made the decisions?

Dotty chose the subject and the camera movement, checked the underside against real footage, questioned the number of crumbs, and chose the apple-centred gravity field. AI tools helped explore storyboards. Codex assisted with modelling, code, tests and capture. A fixed fruit profile and matched frames let us judge each revision. The runtime draws the scene from geometry, materials and simulation data.

[Back to the project](../README.md) · [Sources](sources.md) · [Test results](checks.md) · [Credits](../licenses/README.md)
