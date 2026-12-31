# Credits and licences / クレジットとライセンス

[Dotty](https://x.com/dotty_yoso_neko) directed the work. OpenAI Codex assisted with implementation, testing and recording. The AI sound samples were generated with OpenAI Sound. The alternative synthesised effects are implemented in the source tree.

Dottyが題材・造形・演出を決め、実装、検証、収録にOpenAI Codexを使いました。AI効果音はOpenAI Soundで生成しました。合成音の実装も含まれます。

## Code

The [MIT licence](../LICENSE) covers Dotty’s original code and accompanying documentation. The following libraries are bundled in the HTML. They retain their own licences.

自作コードと付属の文書には[MITライセンス](../LICENSE)を適用しています。HTMLに組み込んだ各ライブラリのライセンスとソースを以下に示します。

| Project | Use | Terms |
|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) 0.187.0 | WebGPU renderer, TSL and controls | [MIT](three.txt) |
| [Rapier JS](https://github.com/dimforge/rapier.js) 0.21.0 | Rigid bodies and contacts | [Apache-2.0](rapier.txt) |
| [Mediabunny](https://github.com/Vanilagy/mediabunny/tree/v1.66.5) 1.66.5 | Browser recording | [MPL-2.0](mediabunny.txt) · [Unmodified package with source](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.5.tgz) |

## Shared runtime

- [Adam Chernick / Codevember 2026](https://github.com/acher249/codevember-2026) — seed handling and renderer fallback in [random.js](../shared/random.js) and [runtime.js](../shared/runtime.js). [MIT notice](Codevember-acher249.txt). The generator uses [Tommy Ettinger’s Mulberry32 algorithm](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c).
- [akella / 23-magma](https://github.com/akella/codevember-2026/tree/main/23-magma) — reference for the optional camera framing workflow in the shared runtime.

共通部分ではAdam Chernickの乱数の固定と描画方式の切り替え、akellaのカメラ位置の検討方法を参考にしました。乱数生成にはTommy EttingerのMulberry32を使っています。

## Media / 収録素材

| Files | Origin | 由来 |
| --- | --- | --- |
| [demo.mp4](../media/demo.mp4) · [preview.gif](../media/preview.gif) · [sky.jpg](../media/sky.jpg) | Captures from Dotty’s artwork. The MP4 also plays when live rendering is lost. | 本作品の動画とプレビューです。描画を続けられなくなった場合にも同じMP4を再生します。 |
| [Fruit](../media/studies/fruit.jpg) · [Base](../media/studies/pooled-base.jpg) · [Tap](../media/studies/fracture.jpg) · [Return](../media/studies/return.jpg) | Dotty’s fruit and coating studies, stills from the demo and a separate 118-piece test. | 果実と飴だまりの試作、実演動画のコマ、118枚で重力を切り替えた別の検証映像からの抜粋です。 |
| [sugar-takes.json](../days/2026-12-24-ringo-ame/facet/sugar-takes.json) · [sugar-accents.json](../days/2026-12-24-ringo-ame/facet/sugar-accents.json) · [landing-takes.json](../days/2026-12-24-ringo-ame/facet/landing-takes.json) | OpenAI Sound effects selected and edited for this piece. [Playback](../days/2026-12-24-ringo-ame/facet/ai-sound.js) decodes the embedded PCM at 48 kHz. | OpenAI Soundで生成し、選定・編集した飴の音と串・果実の着地音です。48 kHzのPCMを内蔵しています。 |

This inventory records the origin of media used in the piece. It grants no separate licence for a standalone sample pack. The [observation log](../process/sources.md) links to external works. Their images, recordings and audio are excluded from this repository.

この一覧は作品で使う素材の出所を示すものです。音源集などとして単独で再配布するための許諾は別途設けていません。[出典一覧](../process/sources.md)の外部作品はリンクで紹介し、元の画像・映像・音声は収録していません。

[Making of](../process/README.md) · [制作記録](../process/README.ja.md) · [Checks / 検証](../process/checks.md)
