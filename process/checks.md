# Reproducing the release checks / 検証を再現する

[English overview](../README.md) · [日本語版](../README.ja.md) · [Making of](README.md) · [制作記録](README.ja.md)

We tested a clean checkout on Windows with Node.js 22.22.0, npm and Chrome. Run each command from the root. The last two tests expect Chrome with WebGPU. Close other GPU-intensive applications if you want comparable live timings.

Windows、Node.js 22.22.0、npm、Chromeで検証しました。リポジトリのルートで順番に実行します。最後の2本はWebGPUが使えるChrome向けです。

~~~sh
npm ci
npm run build
npm test
npm run test:gravity
npm run test:live
~~~

| Check / 検証 | Conditions / 条件 | Result / 結果 |
| --- | --- | --- |
| [Package](../tests/package.mjs) | Local links, installed runtime licences and versions, output files / 文書内のローカルリンク、依存3件の原文と版、出力ファイル | HTML and MP4 match the staged files byte for byte / HTMLと動画が同梱版とバイト単位で一致 |
| [Sequence](../verify.mjs) | 720 steps at 30 Hz, 1200 × 1200. Start the demonstration at step 24 and change the light at 331 and 541. / 24コマで実演、331と541で光を切り替え | 7 samples, 0 → 13 → 72 pieces. Night reached, then morning, then daylight. / 7時点で0枚、13枚、以後72枚。月夜から朝焼けを経て白昼に復帰 |
| [Player](../verify.mjs) | 1200 × 844 and 390 × 844, touch emulation at 390. Dispatch the app’s `art-lost` event. / 幅390ではタッチをエミュレートし、描画を失うイベントを送信 | Source link target and clickability checked. MP4 playback advances at both sizes. / リンク先と操作可能な状態を確認。両サイズで動画の再生位置が進行 |
| [Gravity](../tests/gravity.mjs) | 118 pieces, 1280 × 840, 1,200 steps at 60 Hz, 6 sky transitions. / 夕暮れと朝焼けの途中で重力を24回変更 | All 118 pieces kept. Floor and light tracked together. Largest changed area on a switch was 12.41%. / 118枚を維持し、床と光の進行度が一致。切り替え時の最大変化面積は12.41% |
| [Live input](../tests/gravity.mjs) | 1920 × 1080, 4 sky transitions, 17 gravity button presses. / 実時間で光を4回、重力を17回変更 | All 118 pieces landed in daylight. / 白昼の卓上に118枚が着地 |

## What the numbers mean / 数値の読み方

The gravity check starts with an orbit and nine more peels. It compares consecutive frames at 320 × 210. A pixel counts if any RGB channel changes by at least 24 on a 0–255 scale. This includes the falling apple and flying pieces. The test flags changes across 25% or more of the picture at the moment of a switch.

重力テストは公転に入ってからさらに9回剥がします。320 × 210に縮小した隣り合うコマで、RGBのいずれかが0〜255の範囲で24以上変わった画素を数えます。リンゴや破片の移動も含みます。重力を切り替えたコマで画面の25%以上が変化すると失敗します。

The fixed clock lets us repeat inputs. Live input checks completion on this machine. Sustained frame rate, real phone performance, actual device loss and subjective audio quality remain separate tests.

固定刻みは入力条件を揃えるための設定です。実時間の試験では操作と着地を確認します。60fpsの持続、スマートフォン実機の性能、実際のGPU切断、音質の評価はこの試験の対象外です。

### Live landing / 実時間の着地判定

One clean-checkout run exceeded the 10-second limit after the last button press. Four instrumented repeats passed. The cause of that timeout remains unconfirmed. The test still fails if the [landing counter](../days/2026-12-24-ringo-ame/facet/main.js) stays nonzero. For rigid pieces this counter tracks direct contact with the table. A piece can [rest on another piece](../days/2026-12-24-ringo-ame/facet/rest.js) without making direct contact. On failure the test now reports the field, floor, lighting and available track samples for up to eight outstanding pieces.

クローン後の実時間テストで、最後の着地判定が一度だけ10秒以内に完了しませんでした。状態を記録して4回繰り返すと、4回とも通りました。原因は未確定です。剛体の着地カウンターは、卓上に直接触れた履歴を見ます。ほかの破片の上で止まった場合は、静止しても着地に数えないことがあります。判定条件は維持し、失敗時に重力、床、光、最大8枚の破片の位置履歴を出力するようにしました。

## Comparison with the studio original / 手元の完成版との比較

For this release we also compared the new build to the preserved studio HTML on the same machine. The 121 files under `days/` and `shared/` matched the original sources. The distribution adds the [Source link and fallback player](../studio.html).

公開準備時に、制作環境から保存した単体HTMLとも比較しました。`days/`と`shared/`に収めた121ファイルは元のソースと一致します。配布用HTMLには[ソースへのリンクと代替動画の再生処理](../studio.html)が入っています。

~~~sh
node verify.mjs /path/to/original/palette.html
~~~

The optional argument enables a second run. We compared the canvas PNG data URLs and scene state at frames **0, 60, 300, 375, 465, 585 and 719**. All seven matched. The original is kept in the studio archive. Use the same renderer for both runs, as pixels can vary across GPUs.

比較用HTMLを引数で渡すと、同じ操作を両方で再生します。上記7コマでキャンバスのPNGデータURLのSHA-256と破片数・光・公転の状態が一致しました。比較元は制作側で保管しています。GPU環境によって描画に差が出るため、同じ環境で比較してください。
