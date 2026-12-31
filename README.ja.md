# Dotty Daily 03 / 林檎飴の引力

[English](README.md) · 日本語

[![赤い飴が曲面のまま剥がれ、青リンゴの周りを巡ります](media/preview.gif)](media/demo.mp4)

**[24秒の動画を見る](media/demo.mp4)** · [手元で動かす](#手元で動かす) · [制作記録](process/README.md)

リンゴに、自分を覆っていた飴を公転させるほどの引力があったら。

赤い飴を叩くと、ひびの下から黄緑色の果皮がのぞきます。丸みを残した一片がリンゴの周りを巡るうちに、左に夕日が沈み、右から朝日が昇ります。

## 操作方法

1. 飴を叩き、ひびをもう一度押すか、縁をなぞって剥がします。串をつかむとリンゴが動きます。
2. 「りんご重力」を選び、実の外側に弧を描きます。輪ができたら、一片だけ逆向きに弾いてみてください。「公転を観る」では一連の操作を自動で再生できます。
3. 太陽を押して月夜になったら、月を押してみてください。一時停止中でも光は移り変わります。
4. 「重力」で卓上に落とせます。配色ボタンで飴とリンゴの色を変えられます。

![同じ公転の途中で移り変わる夕暮れ、月夜、朝焼け](media/sky.jpg)

## 仕組みとコード

| 見どころ | 実装 |
|---|---|
| ひびが広がっても隣の飴は少し残る | [接着](days/2026-12-24-ringo-ame/facet/bond.js)・[割れの蓄積](days/2026-12-24-ringo-ame/facet/progress.js) |
| 曲がった破片の縁に光が差す | [断面の形](days/2026-12-24-ringo-ame/facet/trace.js)・[屈折](days/2026-12-24-ringo-ame/facet/optics.js) |
| 戻ってくる破片と飛び去る破片がある | [指の動き](days/2026-12-24-ringo-ame/facet/arc.js)・[引力](days/2026-12-24-ringo-ame/facet/orbits.js)・[衝突](days/2026-12-24-ringo-ame/facet/orbit-contact.js) |
| 一片が回転すると色が変わる | [飴の光学設定](days/2026-12-24-ringo-ame/facet/colors/pigment.js)・[昼夜の光](days/2026-12-24-ringo-ame/facet/colors/orbit-lights.js) |
| 底に近いほど打音が変わる | [打音の選択](days/2026-12-24-ringo-ame/facet/fracture-sound.js)・[ミキサー](days/2026-12-24-ringo-ame/facet/sound-mix.js) |

## 手元で動かす

Node.js 22.12以上とnpmを使います。リポジトリのルートで実行してください。

~~~sh
npm ci
npm run build
npm run preview
~~~

Viteが表示したローカルURLを開きます。末尾に `?belt=1` を付けると公転から、`?apple=red&candy=film&belt=1` なら赤リンゴとダイクロイックの飴で始まります。日本語表示は `?lang=ja` です。

WebGPUでの初期化に失敗するとWebGL 2を試します。描画できない場合は[720pxの録画](media/demo.mp4)を再生します。録画は30fpsです。実際の描画速度はGPUや画面サイズ、破片数により変わります。

[作品本体](days/2026-12-24-ringo-ame/facet/main.js)と[共通の描画処理](shared/runtime.js)に、[公開ページ用のリンクと録画](studio.html)を加えて[ビルド](build.mjs)し、`dist/` に出力します。編集後に `node build.mjs --stage` を実行すると、ルートのHTMLも更新できます。Chromeが入った環境で `npm test` を実行すると、ビルド結果、公転と昼夜の移行、録画への切り替えを検証します。

## 制作方法

Dottyが題材を選び、形と割れ方を見直し、リンゴ自身に引力を持たせる方向を決めました。AIは構想画、実装、検証、収録を補助しました。最初に苦戦したのは、実の裏で飴が平らに広がって固まる部分です。[制作記録と参考資料](process/README.md)にまとめました。

作者 [Dotty](https://x.com/dotty_yoso_neko) · [自作コードのMITライセンス](LICENSE) · [第三者のライセンスと素材](licenses/README.md)
