# Inside the studio · 制作記録

[English overview](../README.md) · [日本語版](../README.ja.md)

![Sunset, night and sunrise](../media/sky.jpg)

### Where does the red go? / 赤はどこへ行くのか

At first the red follows the shape of the fruit. By the end, the same red describes a path around it. To see how that happens, watch one curved piece pass behind the apple and come back on the other side.

最初は、赤がリンゴの形をしています。飴を剥がすほど実の赤は減り、周りの空間に赤が増えます。曲がった一片がリンゴの裏に隠れ、反対側から戻るところを追ってみてください。

| In the [recording](../media/demo.mp4) | What to try / 試し方 |
|---|---|
| 0.8 s | Tap a crack twice. Watch the edge lift. / ひびをもう一度押し、縁が浮く様子を見ます。 |
| 11 s | Switch to night and look left. / 夜に切り替え、左に沈む夕日を見ます。 |
| 18 s | Switch back and look right. / 昼に戻し、右から昇る朝日を見ます。 |

### Making the shell / 飴の形

Dotty wanted to break the red shell in zero gravity. The early model got the underside wrong. We held the [fruit](../days/2026-12-24-ringo-ame/fruit/shape.js) fixed and rebuilt the [pool of sugar](../days/2026-12-24-ringo-ame/coated/pool.js) around the flattened base. The heavier lip and the thin film over the cheek catch different amounts of light.

出発点は無重力で赤い飴を割ることでした。初期の試作では底の形が実物と合わず、果実の輪郭を固定して、飴だまりだけを作り直しました。薄い胴と厚い縁で光の通り方が変わります。

### Making an orbit / 公転へ

An orbit was one of the first sketches. After testing the pieces under ordinary gravity and in free flight, Dotty chose an asteroid belt as the ending. The field travels with the fruit. In [orbits.js](../days/2026-12-24-ringo-ame/facet/orbits.js), its reach fades between 2.68 and 4.36 fruit radii. Try changing `outerReach` and rebuilding. The range and the steering after collisions are artistic controls.

公転は初期案の一つでした。卓上に落ちる破片と宙に漂う破片を試した後、リンゴ自身に引力を持たせ、飴が小惑星帯のように巡る場面を見せ場に決めました。実の半径を1とし、中心から2.68〜4.36の間で引力の影響を弱めています。届く距離や衝突後の軌道の補助は、見え方に合わせて設計したものです。

### References / 観察に使った映像

- [Candy apple ASMR, 4:28](https://www.youtube.com/watch?v=m9WDuniAJ58&t=268s) — underside and thick rolled edge / 底にたまった飴の縁とその内側の反射。
- [Sugar Geek Show](https://www.youtube.com/watch?v=XM4OZAStDwY) — small chips along a cut / 刃の両側で赤い縁が欠ける様子。
- [キャリナリー福岡, 0:46](https://www.youtube.com/watch?v=KZF0HMISi78&t=46s) — curved sugar fragments. The balloon is hollow, so we used this for shape only. / 中空の飴細工なので、割れても残る曲面の参考に限りました。

These videos were used for observation. The images and recording here come from the running artwork. / 参考映像はリンクのみです。掲載した画像と動画は作品から収録しました。
