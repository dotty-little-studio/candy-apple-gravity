# Credits and licences / クレジットとライセンス

[Dotty](https://x.com/dotty_yoso_neko) directed the work. OpenAI Codex assisted with implementation, testing and recording. The AI sound samples were generated with OpenAI Sound. The alternative synthesised effects are implemented in the source tree.

Dottyが題材・造形・演出を決め、実装、検証、収録にOpenAI Codexを使いました。AI効果音はOpenAI Soundで生成しました。合成音の実装も含まれます。

## Code

The [MIT licence](../LICENSE) applies to Dotty’s original code. Third-party code retains its own terms. / 自作コードはMITです。第三者のコードには各ライセンスが適用されます。

| Project | Use | Terms |
|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) 0.187.0 | WebGPU renderer, TSL and controls | [MIT](three.txt) |
| [Rapier JS](https://github.com/dimforge/rapier.js) 0.21.0 | Rigid bodies and contacts | [Apache-2.0](rapier.txt) |
| [Mediabunny](https://github.com/Vanilagy/mediabunny/tree/v1.66.5) 1.66.5 | Browser recording | [MPL-2.0](mediabunny.txt) · [Unmodified package with source](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.5.tgz) |

## Shared runtime

- [Adam Chernick / Codevember 2026](https://github.com/acher249/codevember-2026) — seed handling and renderer fallback in [random.js](../shared/random.js) and [runtime.js](../shared/runtime.js). [MIT notice](Codevember-acher249.txt). The generator uses Tommy Ettinger’s Mulberry32.
- [akella / 23-magma](https://github.com/akella/codevember-2026/tree/main/23-magma) — reference for the optional camera framing workflow in the shared runtime.

共通部分ではAdam Chernickの乱数の固定と描画方式の切り替え、akellaのカメラ位置の検討方法を参考にしました。実物の観察に使った映像は[制作記録](../process/README.md)にまとめています。
