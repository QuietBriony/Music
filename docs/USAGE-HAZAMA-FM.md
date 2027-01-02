# 📻 Hazama FM 使い方マニュアル

24/7 流しっぱなし対応の生成型フォーカス BGM。**START 一発で永遠に聴ける** 設計。

公開 URL: https://music-stack.pages.dev/fm.html

全体像: [Music Stack System Manual](MUSIC-STACK-SYSTEM-MANUAL.md)
3 app 整合: [CROSS-APP-INTEGRITY.md](./CROSS-APP-INTEGRITY.md)

> **v113-v115 アップデート**: lofi mode を「ノイズで lofi 風に装う」から
> **Salamander Grand Piano (CC-BY) + tone-breakbeat (CDN sample) の Nujabes
> piano trio** に置換しました。lofi 選ぶと:
>
> - chord/pad: 本物の Salamander Grand Piano sampler (左手フル range)
> - bass: 同 Salamander 低オク walking (v170 以降は phrase-aware な interval walk)
> - drum: tone-breakbeat の boom-bap kick/snare + 8th hat
> - synth pad/bass は -26~-28 dB に減衰、glass/voiceDust 系の装飾 noise も大幅減
>
> Band Room の lo-fi master preset と完全同一の音源スタック (3 app 整合)。
> 初回再生時に CDN 経由でサンプルロード (数秒)、以降ブラウザキャッシュ。
> 詳細: [CROSS-APP-INTEGRITY.md](./CROSS-APP-INTEGRITY.md)

---

## はじめに

### 何ができる？

- ボタン 1 個で**作業用 BGM が永遠に流れる**
- 9 つの番組 (fieldStudy / glassCoding / dryGridWork / ghostPressure / voidRoom / hardTechno / liveJazz / nightFunk / quietPiano) を AI が 60–90 秒ごとに rotate
- 7 つのジャンルで気分を切替 (おまかせ / ambient / techno / lofi / jazz / funk / piano)
- iPhone のロック画面に **Hazama FM** ロゴ + 現番組名が表示
- iPhone のホーム画面に**アプリ風アイコン**としてインストール可能
- 一度起動すれば**オフラインでも動く** (Service Worker キャッシュ)

### こんな時に使う

- 作業中 / 読書中 / 寝入りばなの BGM (ANY / piano)
- 集中したいけど無音だと不安な時 (ambient / lofi)
- 動きが欲しい時 (techno / funk)
- 移動中・カフェ・電車内 (オフラインでも音は出続ける)

---

## ホーム画面に追加する (推奨)

### iPhone (Safari)

1. Safari で https://music-stack.pages.dev/fm.html を開く
2. 下部の**共有ボタン** (□↑) をタップ
3. **「ホーム画面に追加」** を選択
4. 名前は「Hazama FM」のまま「追加」をタップ
5. ホーム画面に **ミントの同心円リング** アイコンが現れる
6. アイコンタップで Safari UI 無しのフルスクリーン起動

### Android (Chrome / Edge)

URL 欄の右側に「インストール」アイコンが出るのでタップ → ホーム画面に追加。

### PC (Chrome / Edge / Firefox)

URL 欄の右端のインストールアイコン or メニューから「アプリとしてインストール」。

---

## 基本操作

最初の画面に出るのは、再生・いまの景色・エナジー・ジャンル・30分セットだけです。
ほかの機能は全部「その他」の中にあります。

### START / STOP

真ん中の丸いボタン1つで、始めるのも止めるのもここだけです。

- 開いた直後は「準備中」。音の部品（Tone.js）がそろうと START になります。
  部品が届かなかった時は「開き直す」になります。
- START は約0.3秒で STOP に替わり、約4秒かけて音が大きくなります。準備の途中でも止められます。
- STOP は約3秒かけて小さくなります。画面を隠している時は、1秒以内に止まります。
- 音が小さくなっている間は「止めています」。この間に丸いボタンをもう一度押しても、鳴り直しません。
  続けて押している間は、そのまま「止めています」です。最後に押してから約1秒で START に戻ります。
  この間に30分セットを選ぶと、止まり切ってからそのセットが始まります。丸いボタンで取り消せます。
- 電話などで音が途切れると止まり、その事を1行で伝えます。勝手には鳴り直しません。

音が出ないときは、iPhoneの消音スイッチを確かめてください。消音の時に鳴らす事は、頼んでいません。

### エナジー（静か・ふつう・にぎやか）

拍・低音・ジャンルの層の大きさと、engine の ENERGY が同時に変わります。
ジャンルごとに幅を決めてあり、エナジーで別のジャンルの音へ変わる事はありません。

### ジャンル（ラジオの目盛り）

| 局 | 雰囲気 | おすすめの時 |
|---|---|---|
| **おまかせ** | 時間帯に合わせて、ゆっくり移る | 飽きずに聴き続けたい時 |
| **ambient** | 水と庭の空気 | 朝、寝る前 |
| **techno** | 四つ打ちと acid | 手を動かす時 |
| **lofi** | ピアノトリオと breakbeat | 本を読む時 |
| **jazz** | ブラシと歩くベース | 夜、文章を書く時 |
| **funk** | 跳ねる太鼓とベース | 元気を出したい時 |
| **piano** | 乾いた felt piano | 静かに集中したい時 |

止まっている時に選んだ局は、鳴り始めの1音目から効きます。鳴っている時は約2秒で移ります。

### 30分セット（集中・上げる・夜）

30分かけて、書いてある順に局を移ります。止まっている時に押すとそのまま始まり、
もう一度押すと、音はそのままでセットだけ外れます。

## その他

### SYNC

いまのジャンル・エナジー・テンポ・聴いた長さなどの設定だけを控えます。音・録音・歌詞は入りません。
押すとすぐ下に「次は○○（理由1行）→ 開く」と「Deskでくわしく」が出ます。

- chill・namima・Drum Floor へは、URLに `?from=fm&g=…&energy=…&bpm=…` を付けて渡します。
- Desk へは、URLの `#sync=…` に今のSYNCの中身を圧縮して渡します（16,000字を超える時は付けません）。
- 開いた先でも、本人が押すまで音は鳴りません。

### 巡る・マイク・AIの太鼓・40Hz・軽さ

- **巡る**：約40秒ごとに、別の局とエナジーへ移ります。聴き比べ用です。
- **マイク**：歌や手拍子の強さに太鼓が反応します。録音はしません。
- **AIの太鼓**：Magenta DrumsRNN で4小節だけ太鼓を足します。初めて押す時に約5MBを読みます。
- **40Hz**：音全体に 40Hz・深さ8% の揺れを、3秒かけて足します。既定は使いません。設定は残ります。
- **軽さ**：自動／軽い／全部。音が途切れる端末では「軽い」にします。設定は残ります。

---

## 画面で見えるもの

- **大きな文字**：いまの景色（番組）。60〜90秒ごとに移り、その時に曼荼羅が明るくなります。
- **細い線**：次の景色までの進み具合。
- **小さな文字**：曲の展開と、次の景色。
- 止めてから30分以内に開き直すと「前回の続き：jazz・ふつう」と出て、局とエナジーが選ばれた状態になります。

---

## ロック画面・コントロールセンター

iPhone をロック中・コントロールセンター・bluetooth ヘッドフォン:
- **Hazama FM** の文字 + ミントアイコン + 現番組名 が表示される
- 物理 Play/Pause キーで START / STOP できる
- **次へ** / **戻る** で ENERGY を low → mid → high にサイクル
- 車載機が rewind / fast-forward 系の信号を送る場合は、アプリ内 OUTPUT を
  5 刻みで下げ上げする fallback として扱います

「その他」の「音の出口」は、いまの鳴らし方（通常／裏でも再生 など）を出します。
押すと、つなぎ・出力先・音の状態を見ながら「つなぎ直す」を使えます。
車載 / Bluetooth で鳴らない時の確認用です。

これを Media Session API と呼ぶ標準仕組みで実装。

---

## 細かく触りたい時

「その他」の一番下に、ほかのアプリへの入口があります。

- **Core Rig**：9つのつまみとパッドで音を作ります（[`USAGE-MUSIC-CORE-RIG.md`](USAGE-MUSIC-CORE-RIG.md)）。
- **Band Room**：いまの局を、太鼓の型の候補として渡します。例：`lofi` は `boom-bap`、`jazz` は `jazz-brush`、
  `techno` は `four-on-floor`。Band Room 側で押すまで差し替わりません。
- **Drum Floor**：局・エナジー・テンポだけを渡します。`再生` を押すまで鳴りません。

### Melodic Director

v169 以降は、FM の短い旋律断片も 8〜16 bar phrase ごとに key / contour /
chord turn が動きます。長く聴いて「同じ旋律に張り付く」時は、まず 16 bar ほど
待って `window.MusicRuntimeState.melodicDirector` の `key` / `contour` が変わるか
確認します。

### Bassline Director

v170 以降は、FM と Music Core Rig の bassline も 4〜8 bar phrase ごとに
pattern / interval walk / ghost push が動きます。lofi の Salamander walking bass
と dub electric bass も同じ director を使うので、root / 5th / octave の固定巡回に
張り付きにくくなります。確認時は `window.MusicRuntimeState.basslineDirector` の
`pattern` / `gate` を見ます。

---

## 追加機能 (v32 以降)

### ホーム画面に置く案内

題名の下に、1行だけ出ます。「方法」で手順が開き、×で閉じると次からは出ません。
ブラウザーが対応していれば「置く」で直接置けます。

### 🌙 90 分後の自動フェードトゥスリープ

START から **90 分連続再生** すると、自動的に **30 分かけて output_level
を 100 → 25 まで降ろします** (寝落ち想定)。聴こえなくなるほどではなく、
気付かないほど静かに沈める設計。

途中で **エナジーかジャンルを押す** か **STOP する** と
すぐ取り消し、元の大きさへ戻ります。

### 聴いた記録

「その他」の「聴いた記録」に、どのジャンルをどれだけ聴いたかと、移り変わりが出ます。
2秒ごとに新しくなります。記録は端末の中だけに残り、音には影響しません。

### ジャンルごとの色

選んだ局で、ボタン・目盛りの針・線の色が変わります。

### 📱 Android ロングプレス・URL ショートカット

Android で Hazama FM アプリアイコンを長押しすると、ジャンル直接起動の
メニューが出ます (PWA manifest shortcuts):

- 📻 Piano / Jazz / Lofi / Techno / Ambient

URL でも直接ジャンル指定可能:

```
https://music-stack.pages.dev/fm.html?g=jazz
```

`?g=<genre>` で起動時にそのジャンルが選択された状態に。
iOS Safari の長押しメニューは対応してないが、URL パラメータは効きます。

---

## トラブルシューティング

### 音が出ない (iPhone Safari)

- **消音スイッチ** を確かめる（消音の時は鳴らさない決まり）
- **メディア音量** (ボリュームボタン) を上げる
- 「その他」→「音の出口」→「つなぎ直す」
- それでもダメなら STOP → START を再度タップ
- **HOME 画面追加版** の方が安定する (Safari UI 経由より許可が緩い)

### 音が小さい

- Hazama FM を閉じて開き直す
- エナジーを「にぎやか」にする
- Chrome / iPhone のメディア音量を Apple Music と同じ位置にする
- それでも小さい場合は、ジャンルを `techno` / `piano` に切り替えて
  音量差ではなく genre source 自体が聴こえているか確認

### 画面ロック中に止まる

- iOS の制約で、Web Audio はバックグラウンド再生が完璧ではない
- **HOME 画面アプリ版** を使うと WakeLock が効きやすい
- Bluetooth ヘッドフォン接続中の方が継続率高い (Media Session 効果)

### ジャンルを変えたら音が消えた

- クロスフェード中 (1.5 秒) は一時的に静かになります
- それ以上経っても無音なら STOP → START

### iPhone のホーム画面アプリで起動したら昔の版が出てくる

- Service Worker のキャッシュが古い可能性があります
- まずアプリを閉じて、通常のブラウザタブで Hazama FM を 1 回開き直します
- そのあとアプリを再起動すると、最新版に切り替わります
- まだ古い場合だけ、アプリを長押し → 削除 → 再追加で cache を完全に捨てます

### 「開き直す」と表示

- ネット接続を確認
- ブラウザを別タブで開き直す
- それでも続くなら https://music-stack.pages.dev/ （Core Rig） で動くか確認 → engine.js の問題か通信問題か切り分け

---

## デバッグ (開発者向け)

ブラウザ DevTools のコンソールで:

```js
// 現在の番組
window.MusicRuntimeState.radioBrain.active

// 次に来る番組
window.MusicRuntimeState.radioBrain.next

// 各番組の重み (どの程度 rotate に選ばれやすいか)
window.MusicRuntimeState.radioBrain.weights

// flavor 層の動作確認
window.GenreFlavor.state
// → { started: true, genre: "piano", scheduled: 5, source: "chill-recipe:piano-jazz-chill+foreground-piano+planing-reply", outputLevel: 96, masterLevel: 1.242, role: "chill quiet piano memory", ... }

// SYNC で他repoへ渡る metadata-only のFM文脈
window.MusicSessionPacket.build().performance_state.hazama_fm

// preset がちゃんとロードされたか
window.HazamaPresets.available("chill-piano-recipe")
window.HazamaPresets.get("drum-frames-jazz")

// 4 bar pattern variation の console log を一時的に出す
localStorage.setItem("music.debug.patternVariation", "1")

// phrase-locked mode change の console log を一時的に出す
localStorage.setItem("music.debug.barCounter", "1")
```

`source` 欄が `default` の時はハンドコード synth、`chill-recipe:*` /
`drum-frames` / `namima-preset:*` の時は preset 駆動です。
`role` / `edge` / `feedback` は、SYNC で Music stack 側へ渡すための
metadata-only な聴感メモです。音源や録音を自動共有するものではありません。
`performance_state.hazama_fm.engine_translation` は FM pill に合わせた Music 本体
側の bus mix 抑制メモで、`piano` / `techno` では本体の pad / glass / memory 系を
下げて flavor layer を主役にします。
