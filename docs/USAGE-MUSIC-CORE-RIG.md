# 🎚️ Music Core Rig 使い方マニュアル

9 フェーダー直接操作の **生成型音楽 mixer**。リアルタイムに音色を作りながら聴く・録る用。

公開 URL: https://music-stack.pages.dev/

全体像: [Music Stack System Manual](MUSIC-STACK-SYSTEM-MANUAL.md)
3 app 整合: [CROSS-APP-INTEGRITY.md](./CROSS-APP-INTEGRITY.md)

> **v113-v115 アップデート**: 共有エンジン `engine.js` の lofi mode が
> Salamander Grand Piano + tone-breakbeat の **完全 piano trio + breakbeat**
> 構成になりました (Hazama FM と同じ整合)。energy slider を 34-67 帯に置けば
> lofi mode に入り、本物のピアノ chord + walking bass + boom-bap drum が鳴ります。
> v170 以降は bassline director も共有され、Core Rig 側でも walking bass の
> gate / interval walk が phrase ごとに動きます。
>
> 現行RECはブラウザ対応によりM4A / WebM。必要なら音声変換してBand Roomの **🥁🎸🎹 external stems slot** に
> drag-drop で素材橋。lofi mode の録音は Nujabes 寄り素材として Band Room
> の Tabasco に重ねられる。

---

## はじめに

### Hazama FM との違い

| | Hazama FM | Music Core Rig |
|---|---|---|
| 用途 | 流しっぱなし作業 BGM | 音作り・特定の質感探し |
| 操作量 | START 1 タップで完結 | 9 フェーダー + AUTO MIX + CULTURE 等で詳細制御 |
| UI | 1画面に5つだけ | つまみとパッドが先、ほかは引き出し |
| 録音 | REC（M4A / WebM、ブラウザ対応による） | 同じrecorderでM4A / WebM保存 |

両方とも **engine は同じ** (engine.js)。違いは UI の見せ方だけ。

### こんな時に使う

- Hazama FM で流れてる音の「中身」を見たい時
- 自分で音を作り込みたい時
- 録音したい時（出力形式とSonar / iPhoneへの渡し方は総合manualへ）
- マイクで歌って engine に追従させたい時 (MIC follow)

---

## ホーム画面に追加する

### iPhone (Safari)

1. https://music-stack.pages.dev/ を Safari で開く
2. 共有ボタン → **「ホーム画面に追加」**
3. 名前は「Music Core Rig」のまま「追加」
4. ホーム画面に **オレンジ色の 9-fader 放射状アイコン** が現れる

### PC

URL 欄のインストールアイコンから「アプリとしてインストール」。

両方追加すれば、ホームに **📻 Hazama FM (ミント)** と **🎚️ Music Core Rig (オレンジ)** が並ぶ。

---

## 画面の構造

上から、次の順に並びます。下の START / STOP / REC は、いつも同じ所に1段だけ出ます。

1. ← 音を選ぶ（聴く物を選ぶ画面へ戻る）
2. いまの状態と BPM
3. **ENERGY** と、いまの音の種類（ambient / lofi / techno）
4. **パッド** DRIFT / REPEAT / PUNCH / VOID
5. 8つのつまみ（PCでは縦に並ぶ）
6. AUTO、一周の長さ、音量
7. 引き出し：音色と場面／渡す・録る・マイク／使い方
8. ほかのアプリへの入口

---

## 9 フェーダーの意味

engine がこれら 9 つの値を読んで音色を組み立てます。
中央 50 が neutral、端に振るほど性格が強く出る。

### ENERGY (静⇄動) ★主軸

- **静側**: 音数少ない、ゆっくり、空間多め
- **動側**: 音数多い、速い、密度高い

迷ったらまず ENERGY だけ動かす。

34 と 68 を境に、音の種類そのものが ambient → lofi → techno と替わります。鳴っている間は
曲の区切り（16小節ごと。長いと1分ほど）まで待ってから替わり、それまでは行き先の名前が点滅します。
止まっている間に動かした ENERGY は、鳴り始めから効きます。

### 8つのつまみ

| fader | 静側 (低) | 動側 (高) | 効くもの |
|---|---|---|---|
| **WAVE** (波観) | Soft | Wild | 波形の形・ノイズの量 |
| **THOUGHT** (思観) | Simple | Complex | 旋律の組み立て密度 |
| **CREATION** (創観) | Plain | Crazy | 即興・実験度 (ハイは破綻寄り) |
| **VOID** | 満ちる (Full) | 空ける (Empty) | 空間と密度のバランス。上げるほど空間が多い |
| **CIRCLE** (円観) | Edge | Smooth | 角の取り方、トーンの丸さ |
| **BODY** (体観) | Light | Heavy | 低域の重み、ベース感 |
| **VALUE** (財観) | Sparse | Dense | テクスチャの粒子密度 |
| **OBSERVER** (観察者) | Near | Far | 距離感、リバーブ感、ステージ深さ |

組み合わせの感触:
- **静 + WAVE Soft + VOID 高 + OBSERVER Far** → アンビエント
- **動 + WAVE Wild + BODY Heavy + CIRCLE Edge** → ハードテクノ寄り
- **中庸 + THOUGHT 高 + CREATION 高 + WAVE 中** → IDM / 実験
- **静 + THOUGHT 低 + OBSERVER Far + CIRCLE Smooth + BODY Light** → ピアノ部屋

---

## AUTO と「音色と場面」

9 フェーダーを engine が自動で揺らすモード。
**自分で動かすか、engine に任せるか**を切替。

### 一周（1〜10分）

シーン (haze / stir / tangle / body / open) を巡回する周期。
3 分推奨。短いほど目まぐるしく、長いほどじっくり進む。

### AUTOの流れ（ARC）

画面では「場面を巡る」が LIVE、「長い一曲のように進む」が ARC.36 です。

- **LIVE**: シーンサイクルだけ。50 分アークなし。
- **ARC.36**: 50 分超のロングアーク (submerge → sprout → ferment → exhale 等)。
  長時間流したい時。

### 作風（CULT / Culture grammar）

7 つのカルチャーから音色の文法を選択:

| 表記 | 値 | 雰囲気 |
|---|---|---|
| AUTO | auto | engine が自動選択 |
| HAZE | ambient_room | もやっとしたアンビエント部屋 |
| TAPE | tape_memory | カセット記憶風 lofi |
| BROKEN | broken_machine | グリッチ・壊れた機械 |
| GHOST | ghost_dub | ダブ・幽玄 |
| ACID | acid_core | アシッド・テクノ |
| CHROME | chrome_hymn | クローム・金属シマー |
| EARTH | earth_reed | 自然・有機・生音感 |

### 思いつき（IDEA / Odd Logic）

engine に「異論」を投げる仕組み。AUTO で自動投入、「いま1つ」（ASK）で手動投入。

### 音量（OUTPUT）

マスター音量 (0–100)。50 で gain ~1.0、80 で ~1.85、88 で ~2.17、100 で ~2.65。
v154 以降の default は 88。90 以上は engine の limiter に当たりやすいので、音割れや pumping が出たら少し下げます。

### 音の出口（AUDIO）

出力デバイス選択。Bluetooth ヘッドフォン繋ぐと出てくるはず。

### 画面を点けておく・アシッドの音

- 鳴らしている間は、設定なしで画面が点いたままになり、止めると元へ戻ります。
- **画面を点けておく**（以前の KEEP）：止めている間も点けておきたい時の切替。「渡す・録る・マイク」の中
- **アシッドの音**（以前の ACID）：作風に関わらず acid の音を足す切替。「音色と場面」の中

どちらも「使う」を押すと「使っています」に替わり、もう一度押すと戻ります。

---

## Performance pad (4 個)

一瞬だけ engine に「演出」を注入するボタン。

| pad | 効果 |
|---|---|
| **DRIFT** (源流) | 旋律を漂流させる、ゆっくりずらす |
| **REPEAT** (反復) | モチーフを刻む、繰り返し強調 |
| **PUNCH** (打撃) | 強い 1 撃 (kick / body 系) |
| **VOID** (空白) | 一瞬の空白を入れる |

押している間だけ効き、離すと元へ戻ります。キーボードでは Enter / Space で一打。

止まっている時に触ると、指を離した所で始まり、一打目もそのまま鳴ります
（指を外へ滑らせて離せば始まりません）。

---

## REC / MIC / SYNC

### REC (録音)

START中にRECを押すとengine出力を録音開始。ブラウザ対応により**M4A / WebM**で保存します。
最長30秒。もう一度押すと止まり、同じ段に「保存」が出ます。

### マイク (Mic Follow)

「渡す・録る・マイク」の中の「使う」を押します。歌や手拍子の強さと間に、拍が反応します。録音はせず、強さなどの値だけを使います。

### SYNC

「渡す・録る・マイク」の中にあります。押すとすぐ下に「次は○○（理由1行）→ 開く」と
「Deskでくわしく」が出ます。chill・namima・Drum Floor へは音の種類・勢い・テンポを、
Desk へは今のSYNCの中身を、URLに付けて渡します。音・録音・歌詞は入りません。
開いた先でも、本人が押すまで鳴りません。

---

## START / STOP

下端の START / STOP ボタンで engine を起動/停止。電話などで音が途切れると止まり、
START でまた始まります。勝手には鳴り直しません。

- 「準備中」の間に STOP を押すと、その START は取り消され、後から鳴り出しません。
- 電話の最中などで約8秒たっても始められない時は「始められませんでした。もう一度押してください」と出ます。

クリックすると Tone.js の AudioContext が立ち上がり、engine.js が
Tone.Transport を回し始める。

---

## 使い方の例

### 例 1: 1 時間集中作業

1. AUTO を入れ、一周 5分、AUTOの流れ「長い一曲のように進む」、作風と思いつきは「おまかせ」
2. ENERGY 30 (静寄り)、VOID 70 (空間多め)
3. START

放置で 50 分アーク全体を経験できる。

### 例 2: 特定のテクノ感を探す

1. AUTO は切る (自分で動かす)
2. 作風「アシッド」、思いつき「出さない」
3. ENERGY 80、BODY 80、CIRCLE 30 (Edge 寄り)、VOID 10
4. START → 細かく fader 動かして調整
5. 気に入ったら REC で録音

### 例 3: 歌に合わせて伴奏 (MIC follow)

1. 作風「土と葦笛」(生音感)、CREATION 60、THOUGHT 60
2. 「渡す・録る・マイク」の中のマイクを「使う」にする (マイク許可)
3. START → 歌うと engine が応答してくる

---

## トラブルシューティング

### 音が出ない (PC / iPhone 共通)

- まず 音の出口を確認
- 音量が 0 になってないか
- 音が出ないときは、iPhoneの消音スイッチを確かめてください。メディア音量も上げる

### CPU 負荷が高い (古い PC / iPhone)

- VALUE / THOUGHT を下げる (粒子・旋律密度を抑制)
- 思いつきを「出さない」にする
- 一周を長く (10 min) して切替頻度を下げる

### 録音ファイルが無音

- 音量が 0 だった可能性
- START 押した後 REC ON が正しい順序

### Hazama FM と並べて使うとき

- 同時起動はできない (Tone.js AudioContext は 1 個)
- Hazama FM 起動中に Music Core Rig 開くと、後から開いた方が動く
- 切替時は片方の STOP を必ず押してから

---

## デバッグ (開発者向け)

```js
// 9 fader の現在値
window.MusicRuntimeState.faders   // 存在しない場合は下記で個別取得
[
  document.getElementById("fader_energy").value,
  document.getElementById("fader_wave").value,
  // ...
]

// 現在の AUTO MIX 状態
window.MusicRuntimeState.albumArc   // ARC 状態
window.MusicRuntimeState.culture    // CULTURE 状態
window.MusicRuntimeState.proposal   // IDEA / Odd Logic 状態

// 番組ローテ (Hazama FM と共通)
window.MusicRuntimeState.radioBrain.active
```

---

## さらに詳しく

- [HAZAMA-FM-ARCHITECTURE.md](HAZAMA-FM-ARCHITECTURE.md) — システム全体像
- [music-radio-brain.md](music-radio-brain.md) — engine.js の番組ロジック
- [music-orchestra-protocol.md](music-orchestra-protocol.md) — SYNC packet 仕様
- [reference-driven-generative-rig.md](reference-driven-generative-rig.md) — engine 設計思想
