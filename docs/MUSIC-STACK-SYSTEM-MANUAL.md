# Music Stack — 全体像と使い方

2026-10-19 v425: 分離前の仮ミックス7曲に、26 Hzの低域整理・230 Hzの−1.5 dB・3.2 kHzからの+0.5 dBの軽いライブ補正を追加。圧縮・gate・追加残響・幅の拡張は使わず、原音ファイルを保持する。元の仮ミックスとのA/Bは曲ごとに音量を合わせ、40 msで切替。パート別は歌・ギターほか・ベース・ドラムのminus-oneをワンタップで選べる。分離漏れと元録音の歪みは残り、分離品質の向上を意味しない。cache `hazama-fm-v425` / client `band-room.js?v=br-258` / CSS `band-room.css?v=br-97`。

2026-10-18 v424: AIベースの長い保持音が3秒の音源末尾で途切れる問題を修正。ベースだけ16 kHz／8秒へ延ばし、譜面の音長・自然減衰と次音でのdampingを保つ。53 buffer／15,274,240 bytes、再生node数と128発の上限は維持。原音・採譜イベント・ギター／ドラム音色は保持。分離前原音の終端を7曲の譜面metadataへ結び、ベースのreleaseを録音終端以内に収める。シーク直後の小節処理を確実に起動し、全パートが1小節遅れて鳴るケースも修正。分離前原音も参照し、裏付けの弱い音高変更は不採用。cache `hazama-fm-v424` / client `br-257` / bank v5 / adapter v7。

2026-10-13 v420: 原音otherの帯域エネルギーとspectral fluxを照合し、5曲のギター351打点を約12〜65 ms前へ補正。note-offと強弱を保持し、ベース・ドラムと同じ原音時刻に寄せた。連続ストロークの前後で安定し、CQTとlinear STFTの両方が支持する5和音を追加。従来の和音注釈は補正後の各行へ結び直す。原音・他パート・音源bankは保持。分離漏れと未採譜／曖昧な音は残り、完全再現・聴感合格とはしない。cache `hazama-fm-v420` / client `br-253`。

2026-10-13 v419: 短いTABASCOを200打以上の固定条件で除外していた採譜処理を修正。原音drumsから204打を採用し、うち128打を立ち上がりへ合わせ、10打の弱い同時cymbalを補った。曲の進行に沿うドラム譜を通常ARCBで使用する。AIの開始／seekでは音の予約時刻と再生時計を一致させ、look-ahead分の先走りを修正。ギター・ベースの譜面、音源bank、原音と仕上げは保持。クラス推定・分離漏れと実iPhone聴感は未解決。cache `hazama-fm-v419` / client `br-252`。

**普段の入口は [Music Stack Listen](../listen.html)。このページは「何を、どこで、どう使うか」の正本です。**

2026-09-07にactive 5 repoのローカルソースを照合。これは実装の棚卸しであり、
全曲の聴感合格・現在の配線・別PCの同期・YouTube投稿済みを証明するものではありません。
機能台帳は [config/music-stack-tools.json](../config/music-stack-tools.json)。
下の全道具一覧とListenの一覧は同じJSONから生成します。

2026-09-08の統合改善: private制作ノートもこの道具IDを参照し、作品→編集・生成の手順へ
接続します。public側に個人の作品一覧や保存先は載せず、各正本を保ったまま結合します。

## 1. 最初に理解すること

### 公開ページは既存の箱を流用する（2026-10-01）

新しいCloudflare Pagesプロジェクト・GitHub Pages repo・並行した一覧は、本人が明示依頼した時だけ作る。
Musicは既存`music-stack`、独立試奏台は既存`music-private-live-workbench`で更新する。
mainへのmergeだけではMusicのCloudflare手動配信は更新されないため、同じprojectへdeployして確認する。
更新ごとの一時URLは版の参照用。利用者へは普段の固定URLを案内する。

<!-- public-pages:begin -->
普段のブックマークは [Music Stack Listen](https://music-stack.pages.dev/listen.html)。公開先を増やさず、既存のページと道具をここから辿ります。

### 音で選ぶ

- **ARCB 原曲** — ライブの7曲を、最初から最後まで。 「再生」で TABASCO から Sister まで順に聴けます。曲名を押すとその曲から。「リテイク」で同じ7曲のAI再現を聴けます。「遊び検討」は全7曲。「生ベース・小石」を押すと、録音したベースにドラムと薄いギターを重ねた歌なしの一曲を聴けます。「セッション」を押すと、歌とベースに伴奏が応える「Bass Reply」から聴けます。「カラオケ」は月下から5曲。自分のパートを抜いて練習し、録り直しの希望や英詞の修正案を送れます。録音はiPhoneの「ボイスメモ」でも大丈夫。下の練習用リンクからは、Human Fly のドラムや Hey の歌とギターを試せます。 [Tabasco 全7曲](../band-room.html) → [Human Flyの3:10でドラムを練習](../band-room.html?band=tabasco&song=human-fly&mode=stems&t=190&cue=1&mix=drums-only#br-stems) → [Heyで歌とギターを掛け合う](../band-room.html?band=tabasco&song=hey&mode=stems#br-stem-echo)
- **ダブ・エコー** — 低音を残して、声とギターを遠くへ。 Human Flyの0:53で、声のあとをギターの反響が追うところへ。「調和と比べる」で元の演奏に戻り、「0:53に戻る」で同じ一節を比較。「Dub／Acidを聴く」から曲全体のアレンジも選べます。 [Human Fly · Dub · 0:53](../band-room.html?band=tabasco&song=human-fly&mode=stems&t=53&cue=1&mix=dub) → [Electric Sheepでリフに返す](../band-room.html?band=tabasco&song=electric-sheep&mode=stems#br-stem-echo) → [リズムだけを掘る](https://quietbriony.github.io/drum-floor/)
- **テクノ・303** — 反復の中に、小さな事件。 試奏台で再生し、明るさを一つ動かす。気に入った音を固定してから、別のパートを変える。 [ライブセットを開く](https://music-private-live-workbench.pages.dev/?stage=techno) → [音の密度を探る](../index.html) → [ラジオに任せる](../fm.html)
- **静かな音** — ひとふし弾いて、こだまを待つ。 水面で二音なぞり、指を離して返事を待つ。「朝の庭」でも同じ二音を。葉がひらく間と音の跳ね方を聴き比べたら、Chillのピアノでひと息。 [Namima・昼の水面](https://quietbriony.github.io/namima/?scene=water_day) → [Namima・朝の庭](https://quietbriony.github.io/namima/?scene=garden_morning) → [Chill・ピアノトリオ](https://quietbriony.github.io/chill/session.html)

[試聴メモ](../lyric-lab.html#listen-notes)で「残したい」「調整したい」「再生の不具合」を書き分けます。後ろの二つは「聴き直す」に並び、聴き直してから一件ずつ確認済みにできます。感想を共有するときだけ、内容を確認してコピーしてください。

Namimaからは景色と映像、Band RoomのTabascoからは曲・聴き方・自分で固定した位置を引き継ぎます。Human FlyのDubと調和、ドラムだけとドラム抜き、AI再現の「楽器を再演」と「譜面だけ」を別々に聴き直せます。演奏そのものや細かなミキサー設定は保存しません。リンクを開いてから自分で再生します。

### Music — バンド・練習・作品棚

演奏・練習・作品棚を同じMusicから。ギターと三線は「一音ずつ」で練習できます。

| 公開ページ | 用途 |
|---|---|
| [Band Room / ARCB・Tabasco](../band-room.html) | ARCB「Tabasco」のライブ原音を全7曲、曲順に再生。「カラオケ」は月下から5曲。自分のパートを抜いて練習し、録り直しの希望や一行ずつの英詞案を送れます。「リテイク」は同じ曲順でAI再現。「遊び検討」は「いいねのうた（満ち潮）」、Virtual ARCBの2曲（B）、セッション4曲の計7曲。最後は「生ベースに返す｜小石」。 |
| [一音ずつ — ギターと三線](../practice/index.html) | ギター11曲は動画とコード図で弾き語り。三線12曲は、てぃんさぐぬ花・月ぬ美しゃ・安波節の歌詞付き内蔵工工四と、ほか9曲の教材動画で練習。安里屋ゆんたも工工四で区間反復できます。赤田首里殿内・谷茶前節には伝承歌詞の読み方・意味も。 |
| [Hazama FM](../fm.html) | ジャンルを選んで、ラジオのように流す。 |
| [Music Core Rig](../index.html) | つまみを動かし、アシッドやIDMの音を探る。 |
| [Lyric Lab](../lyric-lab.html) | 問い、景色、しぐさから詩を書く。仮歌・伴奏・自分の歌を聴き比べ、試聴メモから同じ曲や景色を開き直せます。 |

### 試奏台 — テクノ・アシッド・アンビエント

試作ミックス、ライブセット、303／909は同じ試奏台。「一緒に鳴らす」で同期して重ねられます。

| 公開ページ | 用途 |
|---|---|
| [Strudel Live Workbench](https://music-private-live-workbench.pages.dev/) | テクノ・アシッド・アンビエントを演奏。音色を固定し、展開を変え、気に入った試作を残す。 |

### ほかの道具 — 静かな音・リズム・段取り

前からある4つのアプリ。それぞれの役割を残して使います。

| 公開ページ | 用途 |
|---|---|
| [Chill Session](https://quietbriony.github.io/chill/session.html) | 静かなピアノに、ベースとドラムを一つずつ。音を抜いたあとの余韻も聴けます。 |
| [Namima](https://quietbriony.github.io/namima/) | 指で音をつなぐと、朝の庭では葉がひらき、夕景ではゆっくり音が下がる。5つの景色を巡り、好きな景色をメモに残せます。 |
| [Drum Floor](https://quietbriony.github.io/drum-floor/) | ドラムのノリ・休符・強弱を試す。 |
| [OpenClaw Desk](https://quietbriony.github.io/openclaw/) | 今日の目的と次の一手を決める。音は出さず、演奏する道具へ渡す。 |

[MusicのGitHub Pages版](https://quietbriony.github.io/Music/listen.html)は同じ道具の別入口。Lyric Labの端末間同期は既存Cloudflare/D1の認証が必要です。
録音・実験・映像はListenの既存sectionへ。test／namima-labは履歴保管で、演奏アプリの一覧には含めません。
<!-- public-pages:end -->

### いまは既存をまとめて磨く（2026-09-20）

2026-10-01の整理：役割の重ならない5 repoは残し、使う道具を用途別の棚へ統合。
回収完了済みの`test`／`namima-lab`は本人承認で正式archiveした。
エッセンスの回収先は[archive audit](archive-repo-harvest-audit.md)。
音源を小さく作り直す最初の候補は[Band Roomのギター・ベース・ドラム試奏](PHYSICAL-BAND-REHEARSAL.md)。
ロック／ジャズの8小節を別スレッドで準備し、3パートを同じ時計で再生する。
通常の曲再生への昇格は音と端末負荷の確認後に行う。

利用者の方針は「新しく作るより、まとめる・磨く・把握する」。
現在の入口はListenとprivateの再開ノートの2つを維持する。
Listenの[年鑑・索引](../listen.html#yearbook)から、repoの始まりと公開実験の履歴を辿れる。
GitHub作成日時とcommit日時は日本時間で表示し、録音日・公開日と混同しない。
個別作品の年鑑、PCごとの担当、実機の確認日、素材の所在は同じprivate再開ノートへ置く。
年鑑は各正本から作る案内であり、新たな作品台帳やPC台帳を増やさない。
ブラウザ制作台（BL-049）と新しい演奏面（BL-045）は着手を保留し、
既存の道具で一つの作品を再訪してから、足りない操作を具体化する。

| まとまり | 中身・見る場所 | 区別すること |
|---|---|---|
| 作品の棚 | [既存の公開デモ](../listen.html#recorded-works)、private再開ノート | 固定音声・比較抜粋・別版。リンクの数を作品数にしない |
| 触る道具 | [用途別の道具](../listen.html#tool-map)、下の実装台帳 | 演奏・静かな音・作品棚・制作工程。5 active repoの役割を保つ |
| 音の実験 | [Musicの3案比較とHazamaの2試聴](../listen.html#sound-experiments) | 別projectの独立した実験。共通runtimeや評価の自動共有ではない |
| 映像・公開 | [既存プレビューと可視化](../listen.html#visual-release) | 制作候補とYouTube等の公開履歴は別に確認 |

関連する公開入口の正本はListenの上記section。デモ用の
`tabasco-acestep-demos`は過去音声を聴く参照棚、`hazama`は別のゲームrepoであり、
active音楽stackに追加しない。既存公開ページの到達性・内容は確認済みだが、
全PCの素材・全公開作品・同名ファイルのhash対応まで確認した一覧ではない。

整理の順番は、**入口をつなぐ → 同じ作品の版・素材を対応づける → 一区間を比較して磨く**。
保存先の移動やrepoの合体は前提にしない。作品ごとの「次の一手」はprivate再開ノート、
一般の実装課題はBACKLOGに戻す。

Music Stackは一つの巨大DAWではなく、**音を探索する小さな楽器群と、作品に仕上げる制作工程**です。
今回の統合は、入口・役割・記録・次に進む道筋を揃えること。repoや音源を丸ごと合体させません。

| 段階 | 主に使うもの | 次へ渡すもの |
|---|---|---|
| 意図を決める | このガイド・reference・Lyric Lab | どんな音にしたいか、残す／削る要素 |
| 聴く・演奏して探る | Core Rig / FM / Band Room / chill / drum-floor / namima | 気に入った瞬間・短い比較メモ |
| 固定素材を作る | 各REC、ACE-Step、オフラインrenderer、制作CLI | 音声・MIDI・seed / prompt |
| 曲に仕上げる | Sonarと選んだNI等の音源、人の演奏 | project・stems・master |
| 聴ける形で渡す | ローカル保存・試聴版・公開担当 | master＋M4A＋制作メモ、確認後の公開URL |

これは**選択と手動受け渡し**の流れです。全アプリを同時再生したり、
一つのボタンで生成からYouTubeまで実行したりする仕組みではありません。
OpenClaw Deskは途中の段取りを見る場所で、音を出す楽器でも別のDAWでもありません。

### 同じ名前でも別物

- **Hazama FM**: ブラウザで動く生成ラジオ。
- **HAZAMA Band Room**: Still Moving等の原音stemsとブラウザAI再現を比較する場所。
- **ACE-Step版**: 別途生成した固定音声。Band Roomの「AI再現」ボタンはACE-Stepを実行しません。
- **YouTubeのhazama**: 公開先。どの生成方式を使った動画かは、音源と公開履歴の照合が必要です。
- **namimaブラウザ**と**namimaのPython renderer**も別の実行系です。

## 2. 全道具一覧

「実装あり」はソースを確認した意味です。好みの音質、実mobile、実MIDI、
cloud認証まで合格済みという意味ではありません。候補・手動・未実装を分けて表示します。
根拠リンクは現行mainへの入口。棚卸し開始時のcommitは台帳の`source_revisions`に保存しています。
今回新設したMusicのガイド・設計は、この変更に属し、開始時commitには含まれません。

<!-- stack-tools:begin -->
### 演奏する・練習する

| 道具・入口 | 今できること／最初の一手 | 保存・境界 | 状態・実装根拠 |
|---|---|---|---|
| [一音ずつ — ギターと三線](../practice/index.html) | ギターのコード・単音と三線の工工四を、譜面と音を合わせて練習する。<br>初回に規約とプライバシーを確認し、動画を使うか選びます。三線は調弦して、工工四と歌詞・読みを見ながら一行反復。ギターは動画とコード図を見ながら。 | 三線12曲のうち、てぃんさぐぬ花・月ぬ美しゃは伝承歌詞1〜3番、安波節は1番を内蔵工工四・読み方・やさしい意味と一緒に練習。マイク・ガイド・手動送り、全画面表示、歌詞の一行だけの反復に対応。縦横とも歌詞・読みを表示し、確認済みの前後の行へ移動できます。安里屋ゆんたも全画面の工工四から練習できます。好きな音から区間を選び、お手本を1回聴いたり、2回ずつ弾いて次へ進んだりできます。スマホのギターは指ガイドから始められます。三線は小さな弾き直しにも対応し、演奏中の「マイク調整」で譜面を見ながら拾う強さを変えられます。三線の工工四では「速さ」でお手本を半分の速さにしたり、弾き始めの4カウントを付けたりできます。通し練習では、お手本を止めた音から弾けます。次回は「工工四の続きへ」で再開。歌詞付き工工四では次に歌う行を先に読めます。「行を選ぶ」で収録済みの読みや対訳を確認し、その行から練習できます。一行反復は「2回ずつ進む」で、弾けたら次の歌詞へ移ります。今の譜字の音も全画面で聴けます。歌詞の横の「1回聴く」で一行のお手本を聴いて行頭から自分で弾けます。全画面の「♪ お手本」で選んだ音から聴き、一行反復では行頭から繰り返します。三線の聴き取り中は譜字を押したときや行替え・反復切替でもマイクを維持し、直前の音の表示と○ OKで確認します。ほか9曲は先生の歌詞付き工工四動画へ。赤田首里殿内・谷茶前節はアプリの読み方・意味を手動送りで併用できます。安里屋ゆんたの歌詞なし内蔵譜も保持。ギター11曲の動画連動コード図・手の形・和音判定は従来どおり。動画のゆっくり再生、短い反復、しおり、途中位置保存、iPhone・iPad表示とPWA更新に対応。 YouTubeは同意してから手動で読み込みます。同意を見送っても内蔵譜と調弦を使え、規約とプライバシーは各画面から確認できます。 利用条件・プライバシーの本文もオフラインで開けます。<br>三線の歌詞付き内蔵譜は伝承3曲の等拍の基礎練習。先生の録音への同期採譜ではありません。赤田首里殿内・谷茶前節は内蔵音符判定・動画への歌詞自動同期が未設定で、動画内の工工四と手動の歌詞欄を使います。近現代曲の歌詞・旋律TAB・録音・教材画像は追加しません。ギター9曲の自動コード時刻は推定の目安。動画・マイクは手動開始で、実iPhone・iPad・実楽器は未確認。マイク許可を記憶するかは端末・ブラウザの管理です。 | 実装あり・実音評価は別<br>[Music/practice/index.html](https://github.com/QuietBriony/Music/blob/main/practice/index.html) / [Music/practice/app.mjs](https://github.com/QuietBriony/Music/blob/main/practice/app.mjs) / [Music/practice/music.mjs](https://github.com/QuietBriony/Music/blob/main/practice/music.mjs) / [Music/docs/PRACTICE.md](https://github.com/QuietBriony/Music/blob/main/docs/PRACTICE.md) / [Music/practice/midi.mjs](https://github.com/QuietBriony/Music/blob/main/practice/midi.mjs) / [Music/practice/songs/provenance.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/provenance.json) / [Music/practice/lyrics.mjs](https://github.com/QuietBriony/Music/blob/main/practice/lyrics.mjs) / [Music/practice/polyphonic.mjs](https://github.com/QuietBriony/Music/blob/main/practice/polyphonic.mjs) / [Music/practice/songs/lyrics-provenance.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/lyrics-provenance.json) / [Music/practice/progress.mjs](https://github.com/QuietBriony/Music/blob/main/practice/progress.mjs) / [Music/practice/songs/tokiyo-study.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/tokiyo-study.json) / [Music/practice/singalong.mjs](https://github.com/QuietBriony/Music/blob/main/practice/singalong.mjs) / [Music/practice/songs/singalong-provenance.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/singalong-provenance.json) / [Music/practice/video-cues.mjs](https://github.com/QuietBriony/Music/blob/main/practice/video-cues.mjs) / [Music/practice/hand-guide.mjs](https://github.com/QuietBriony/Music/blob/main/practice/hand-guide.mjs) / [Music/practice/songs/hand-guide-provenance.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/hand-guide-provenance.json) / [Music/practice/songs/jigsaw-study.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/jigsaw-study.json) / [Music/practice/jigsaw-cues.mjs](https://github.com/QuietBriony/Music/blob/main/practice/jigsaw-cues.mjs) / [Music/practice/singalong-courses.mjs](https://github.com/QuietBriony/Music/blob/main/practice/singalong-courses.mjs) / [Music/practice/songs/tsukinu-provenance.json](https://github.com/QuietBriony/Music/blob/main/practice/songs/tsukinu-provenance.json) |
| [Music Core Rig](../index.html) | 密度と質感をつまみで演奏する中心の音源。アシッドやIDM探索の入口。<br>START → AUTO MIXを手動に → CULTのACIDを試し、まず一つのfaderだけ動かす。 | RECの音声ファイル／SYNCの設定JSON。<br>Hazama FMと同じengine。汎用ピアノロールや303専用16-stepエディタではない。 | 実装あり・実音評価は別<br>[Music/index.html](https://github.com/QuietBriony/Music/blob/main/index.html) / [Music/docs/USAGE-MUSIC-CORE-RIG.md](https://github.com/QuietBriony/Music/blob/main/docs/USAGE-MUSIC-CORE-RIG.md) / [Music/audio/music-recorder.js](https://github.com/QuietBriony/Music/blob/main/audio/music-recorder.js) |
| [Hazama FM](../fm.html) | ジャンルとenergyを選んで流す、少ない操作のラジオ。<br>START → techno / ambient / pianoなどを一つ選び、60–90秒聴く。 | RECの音声ファイル／SYNCの設定・聴感文脈。<br>軽量設定で追加音色の残響・歪み負荷を抑える。YouTubeのhazamaチャンネルとは別のアプリ。新曲をAIモデルで生成・投稿するボタンではない。 | 実装あり・実音評価は別<br>[Music/fm.html](https://github.com/QuietBriony/Music/blob/main/fm.html) / [Music/fm.js](https://github.com/QuietBriony/Music/blob/main/fm.js) / [Music/audio/music-recorder.js](https://github.com/QuietBriony/Music/blob/main/audio/music-recorder.js) |
| [Band Room / ARCB・Tabasco](../band-room.html) | 原曲とAI再現を聴き比べたり、新曲を聴いたり、自分で演奏したりできます。Tabascoの7曲の歌と楽器をパート別に試せます。TABASCOとElectric Sheepはインストです。「カラオケ」は歌のある5曲に対応します。<br>「カラオケ」で歌・ギター・ベース・ドラムから一つ選ぶと、その音を抜いて練習できます。「録り直しの受付」で曲とパートを確認し、場所とひとことを。「歌詞の修正箱へ」で選んだ一行の英詞案を確認できます。「この内容で送る」を押すと管理者だけに届きます。録音はiPhoneの「ボイスメモ」でもOK。「いいねのうた」もボイスメモから生まれました。新しい鼻歌やリフは直接渡してください。「小石」の生ベースのように、その音から一緒に曲を作れます。原曲は「再生」でTABASCOからSisterまで。曲名を押すとその曲から続きます。「リテイク」はAI再現の全7曲。「遊び検討」は「いいねのうた（満ち潮）」から全7曲。13秒過ぎのギターが軽く入り、歌へつながります。「ギターブレイク」で1分45秒から聴けます。「セッション」を押すと、歌に鍵盤、ベースにドラムが応える約1分の模擬演奏「Bass Reply」から「Night Steps」「Pocket Dub」「生ベースに返す｜小石」へ続きます。「生ベース・小石」を押すと、録音したベースにドラムと薄いギターを重ねた歌なしの一曲を聴けます。曲一覧の下の「ARCB Lab　比較・練習・メモ」から、同じ位置で4つの音の比較、パート別の練習、AI再現へ移れます。「ドラム＋ベース」で2人の録音と再合成を聴き比べられます。「＋ 新曲」では選んだ曲の打点と音色を参考に、Bの押し引きで伴奏を作れます。「＋ 新曲」の伴奏と制作版04の新曲は、Bと磨き版を同じ位置で聴き比べられます。ベースだけをBに戻すこともできます。従来のAI再現では「再合成の歌」と「録音の歌」を同じ位置で比較できます。歌詞を変えるときは「英語で歌い替える」からファイルを選び、英語を入力して「この区間を合成」。 原曲アルバム → 音量・再生の設定 → 仕上げで音量補正のみとライブ補正を聴き比べ。再ミックスを聴くならパート別・再ミックス → START。「ライブエコー」の歌・ギター・ドラムはパッドに触れた瞬間の音を拾い、曲のテンポで繰り返します。Heyの0:50、Electric Sheepの0:59では、お手本と28秒の掛け合いを選べます。「あなたの番」で弾いたら「今の返し」を試聴。「保存した返し」と同じ位置から聴き比べて、好きな方を残せます。反復区間ではお手本と自分の番を1周ずつ交代。区間と速さをこの端末に保存でき、練習リンクでも開けます。「助走つきで叩く」で約2小節前から伴奏が鳴ります。全パートで戻せます。 DubはHuman Fly → パート別・再ミックス → Dubで聴く → START。Dubは冒頭から反響が加わり、約49秒からリズム主体、約1:54から2小節グルーヴの展開。調和と比べるで戻せます。 更新は画面上部の「更新を確認」→「リロード」。再生・録音は停止します。 曲アレンジはHuman Fly → パート別・再ミックス → Dub／Acidを聴く → 3版のボタンを選ぶだけで冒頭から再生。音色の調整はその下の折りたたみから。 | ライブ原音7曲、AI再現7曲、遊び検討7曲をそれぞれ連続再生、4つの音の聴き比べ、パート別のミックスと設定のコピー、32小節の新しい伴奏と選んだミックスのWAV。パート別／AI再現では従来のmix REC・4 stems pack・listening note。<br>カラオケの判断とメモは自分用です。受付で送った希望と英詞案は非公開で保存し、音源は別に受け渡します。4つの音の標準は元の演奏を使う端末用の再合成。手元の制作版は本人用ファイルをブラウザで読み込みます。設定やファイルは送信しません。従来の各モードには次の違いがあります。元の録音トラックは残っていません。原ファイルは再圧縮せず、ライブ補正は再生時のEQと曲別音量のみ。元の仮ミックスとの比較音量を合わせています。元からのにじみ・歪みと分離漏れは残ります。ギター用はotherを消すため、ほかの楽器も消えます。パート別の標準は独立した調和ミックス。sound mixで基準へ復帰・旧仕上げと比較できます。旧音量設定は保存。全体RECは新ミックス、4 stems packは従来tapです。AI再現で声が鳴るのは100%のとき。「譜面だけ」と速度変更中は歌の旋律を弦で弾きます。再合成にはその曲の歌を使い、録音の歌を重ねません。歌い替えのデータは付属しません。声と編集した歌詞は共有リンクに入りません。分離したパートには他の音も少し残ります。ドラムには短い打音を使います。ライブ原音は既存GitHub Pagesから順にストリーム再生。最後の曲で停止します。別の盤や聴き方に切り替えると再生は止まります。「リテイク」のAI再現は端末で音を作ります。「遊び検討」の7曲もオンラインで再生できます。「手元の検討盤」で選んだMP3はこの端末にだけ保存します。原音のRECは未対応。採譜した音程や奏法には推定が含まれます。HAZAMAは試作として公開済み。Band Room下部の専用リンクから入り、通常のTabasco選択肢には混ぜません。02のAIは01 frames共有の暫定版。実iPhoneと本人聴感は未確認。 Human Flyのライブ欄は任意ONの303×2と合成ドラム5パート。64小節の展開AUTOと場面キープ、個別固定・サイコロ・16ステップ編集、声／ギターのエコー、残響フェーダーを用意。元の4パートを同じ欄で操作し、曲のSTART／STOP・途中移動・速さと全体RECへ連動。音色・打点・固定・展開・FX・4パート・速さ・位置を端末保存し、停止して復元。旧303保存も可。初期OFF。Acid Dubの3:10〜3:20は録音の打点に合わせた譜面です。ほかの区間は一定テンポで進みます。WorkbenchのFILEは別に保存します。 Human FlyのDubは既存分離パートの別ミックス。元のベースとドラムを保ち、声・ギター・スネアの反響、帯域・左右の動きを組みます。中盤は2小節のリズムを反復。曲の長さは同じです。新しい合成演奏や音源ではありません。全体RECには反響を含み、4 stems packは従来の個別tap。 iPhoneの残響クリアは、端末のレートに合う無音バッファで行います。残響のレートがなお合わない場合は、一部の残響を省く互換再生に切り替わります。 完成アレンジ3版は64小節AUTOとは別に、曲全体の山場・ブレイク・余韻まで固定の構成で進み、完走後は停止します。 | 実装あり・実音評価は別<br>[Music/band-room.html](https://github.com/QuietBriony/Music/blob/main/band-room.html) / [Music/band-room.js](https://github.com/QuietBriony/Music/blob/main/band-room.js) / [Music/presets/bands.json](https://github.com/QuietBriony/Music/blob/main/presets/bands.json) / [Music/audio/premix-player.mjs](https://github.com/QuietBriony/Music/blob/main/audio/premix-player.mjs) / [Music/presets/tabasco-premix/provenance.json](https://github.com/QuietBriony/Music/blob/main/presets/tabasco-premix/provenance.json) / [Music/presets/arcb-retakes/provenance.json](https://github.com/QuietBriony/Music/blob/main/presets/arcb-retakes/provenance.json) / [Music/audio/band-album.mjs](https://github.com/QuietBriony/Music/blob/main/audio/band-album.mjs) / [Music/audio/ai-album.mjs](https://github.com/QuietBriony/Music/blob/main/audio/ai-album.mjs) / [Music/audio/premix-mastering.mjs](https://github.com/QuietBriony/Music/blob/main/audio/premix-mastering.mjs) / [Music/audio/human-fly-versions.mjs](https://github.com/QuietBriony/Music/blob/main/audio/human-fly-versions.mjs) / [Music/audio/physical-band/session-panel.mjs](https://github.com/QuietBriony/Music/blob/main/audio/physical-band/session-panel.mjs) |
| [Strudel Live Workbench](https://music-private-live-workbench.pages.dev/) | 単曲棚を通常6件・ミニマルテクノ1件・アーカイブ3件へ整理し、ジャンル・推定の説明・「試作」を表示する。アーカイブも選び直せる。 試作・A/Bミックス／ライブセット／元の303×2＋909を同じ入口で選ぶ。A/Bをコード・テンポ・混ぜ具合ごとライブセットへ持ち込み、追加ドラムや303風をMUTE解除で足す。自動LIVEの動きを小バーで見ながら、音色・音量・BPMを演奏中に操作する。影グルーヴは量0から静かなHPF補助層を足し、打点・音量・フィルター・小節同期を同じ演奏コードで編集できる。 Afterimage Synth v1は128 BPM・256小節（8分）の単曲。構成と打点を保ち、6打楽器を既存エンジンの合成音へ替えた音色別版。棚から明示Playで冒頭から始め、A/B・LIVE素材には使わない。 Minimal Techno 01は一回再生・固定ループ・自動展開を選び、短い反復を静かに続ける。 LIVEのランダムは反復と返しを組み、気に入ったノリを軸に遊ぶ。低音／返し／パッドを既存の合成音で差し替え、909／808風も切り替える。 LIVEは再生・全体音量・保存を上部に保ち、音色とミキサーを前に出す。シンプル／全操作／聴くだけは同じ演奏の表示切替。<br>ライブセット → Acid Drive / Ambient Driftなどを選択 → 再生 → 少し変える。🎲 楽器だけで音符を保って楽器を替える。好みを残すには上の保存、再開は保存版を開く。楽器の選択・固定は折りたたみ欄、打点・音符・素材A/B・詳しい展開は全操作を開く。コードを見るでも同じコードを開く。試作・A/Bミックスは上の再生／停止で今の演奏をすぐ聴く。単曲は上部の作品音量も操作でき、端末・車の音量は別。試作を選ぶ・コードと音量へ移動できる。Minimal Techno 01はPlay／StopとLEVEL、1回／固定ループ／自動展開で操作。PWAはアプリ更新、PCローカルはREADME → npm run local。 一緒に鳴らす → 一緒に再生 → 303／909音量で重ねる → 組み合わせを保存。上の一覧／選んだ保存版へ戻すで復元。909が少なければ基本4パートを組む。キックを固定 → スネアだけ／ハットだけサイコロ。303／909 AUTOをON、4小節（2／8／16も可）ごとに固定を残して少し変化。鳴らしながら手動操作も優先。打点は元の操作画面へ戻り16ステップで編集。全11パート欄で打点・音量・候補・個別固定を確認。元の全画面からはStrudelと一緒にで今のフレーズを持ち込む。 元の303×2＋909 → RUN → 好きな楽器を固定 → ほかのサイコロと音色フェーダー。ここを戻り先にで一時保持、FILE → SAVEで端末保存。 響きをまとめて遊ぶ → 硬さ／うねり／空間 → A〜Hと名前を選んで音色保存。保存済みボタンは次の小節で呼出。2場面以上で場面AUTO、4／8／16小節で順に巡る。場面棚の持ち運びは組み合わせ保存／JSON、単独FILEには含めない。 歌詞・録音 → 残響の住所（内蔵） → 歌詞を大きく表示 → マイク・録音の準備 → 録音開始。読む場所でサビへ移動、歌詞・名前を編集で文章を直す。録音を終える → 録ったテイクを確認 → 聴く音を選択して試聴 → 歌詞へ戻る・次のテイク → 同じ歌詞画面で演奏を再開 → 録音開始。 音色を残す時は「保存先」でA〜Hを選んで保存。上のA〜Hボタンは呼び出し専用。「別の音源も試す」からRe-Rebirthへ。 | 単曲棚は10件（通常6／ミニマルテクノ1／アーカイブ3）、全件「試作」表示。従来ID・default・保存互換とA/B・LIVE素材8件を保持。Afterimage Synth v1はseed731・曲内master15%。Minimal Techno 01は124 BPM・32小節・約61.94秒、既定は一回再生・曲内master60%。固定ループは32小節（約61.94秒）、自動展開は16小節×4章の64小節（約123.87秒）で元へ戻る。ハットとキックを控えめに抜き、ベースの明るさを変える。ループと自動展開の曲内master上限は60%。この作品の標準音量を旧12%から5倍にし、共通LEVEL・native gainと他作品の音量は保持する。各32小節の終わり4小節でfadeし、次の冒頭はキックだけから入る。両合成単曲は冒頭開始でA/B・LIVE素材から除外。原録音版Afterimage FINAL v1はソースと履歴に保管し、公開ビルドから除外。4セットと引き継いだA/Bは全打点・音符・BPM・音色・22フェーダー・MUTE・素材コード・AUTO・変奏seed/固定/採用前の軸・LIVE設定・影の量/HPF/同期関数を名前付き下書きへ保存。手編集したコード本文をフェーダー操作で上書きしない。V1〜V3保存コードは明示更新まで出音を維持。LEVEL・A/B・acidBros FILEもJSONで別端末へ追加できる。 ランダム候補の音符・装飾打点・音色・楽器・909／808風音源、seed・試行番号・固定・戻り先も同じ保存コードに含む。 歌詞・録音は既存試奏台／元の303単独の双方。名前・歌詞の自動保存、最大5分のミックス／声だけ／演奏だけ、テイク棚12件・250 MB。音声／歌詞TXT／演奏開始時の設定JSONを取り出せる。 内蔵歌詞と自分の下書きを直接選択し、曲別の編集を端末保存。歌詞を大きく表示し、同じ画面でマイク準備／REC／停止、読む章の選択ができる。複数タブの別曲編集を保ち、同じ曲の競合は上書きせず案内する。ミックス／声だけ／演奏だけの選択試聴、棚更新時の再生位置保持、現在の歌詞へ戻る操作ができる。歌詞画面で現在の接続の演奏を再開／停止。試聴で303／909の未保存フレーズ・音色・固定を失わず、次の録音へ進める。<br>スマホPWAはアプリと従来8試作に必要な音を端末保存（約10 MB）してオフライン利用可。PCはローカルHTTPでも同じ画面を使える。後から指定する外部URL・他の標準バンクは自動保存しない。更新は保存後の明示操作。保存削除/OS整理では再準備が必要。JSON転送は手動で未保存編集・音源は含まない。acidBrosは別音源。「一緒に鳴らす」で時計とBPMを共有し、コード／全16パターン／音色／固定／混ぜ具合を既存下書きへ一括保存する。復元は停止状態。組み合わせ入りJSONはパート固定と303／909 AUTO設定を含むschema 4（旧1／2／3も読込可、AUTO OFFで移行）、音声・演奏位置は含まない。旧下書き／FILEは保持。パターンのコード変換・共通マスター処理・チャット即時反映は未実装。公開ページ・コード・自前配信のWAV7本は公開。旧作品の標準音源は最初の明示Play時に従来URLで準備する。Afterimage Synth v1とMinimal Techno 01は録音参照0で、その準備を行わない。Minimal Techno 01はsine kick／white hat／triangle bassの3パート。音量と初回案内のソースを含む公開版。実端末の操作と本人の聴感は別途確認する。LEVELの100%はこの作品の標準音量、0%は無音。端末に保存したLEVELと下書きは保持する。既定の一回再生は32小節で発音終了、UIは自動Stopしないため終了後はStopを押す。反復はPlayした後だけで、Stop後に自動再開しない。自動展開はローカルの固定規則で、外部AIやAPIを呼ばず、音数を増やし続けない。モードはコードと下書きへ残る。A/Bの中央は両方を重ね、追加303風は素材内の303とは別。固定gain 0.7／0.66はリミッターや自動音量補正ではなく、低域を重ねる時は手で音量を下げる。PCの従来7音保存・正式ローカル起動の準備条件は維持。Afterimage Synth v1の3短区間は実音測定済みで、非有限値・クリップ・録音GETは0。全8分の測定は未完了、本人試聴・音色採用・実iPhoneは未確認。第三者録音の公開／商用権利は未解決のまま。 ランダムはボタン時だけ有限候補を作る。キック／スネアの骨格と音量・BPM・MUTE・素材A/Bは保持。アンビエントはパッドの楽器と音色だけ。楽器追加による音声・依存・ダウンロードは不要。選択肢は合成音で実機や生楽器の録音ではなく、固定gainは聴感の自動補正ではない。本人聴感と実端末の操作は別途確認。 元の3モジュール内は同じ音源・時計。Strudelとの同期は明示的な「一緒に鳴らす」で有効にする。モジュールの戻り先はパターン／FILE切替で消え、サイコロと復元は音量・BPMを保つ。元画面のSONG編集や詳細ドラム編集にも戻れる。303／909 AUTOはPATTERNの鳴っている未固定候補だけを少し変え、前の変奏を戻して音数・音程モチーフを保つ。無音・音量・BPMは維持。操作後は現在の音を基準に待ち直す。停止中は進まず、Strudelと同期しても時計は増やさない。 録音は明示操作の時だけ。マイクは別の許可操作で有効化し、スピーカーへ返さない。IndexedDBに端末保存し、録音音声・個人の編集歌詞をサーバーやrepoへ送らない。ミックス録音の0.7は余裕を持たせる固定gainでリミッターではない。声は別ファイルにも入力をそのまま記録。別ファイルの開始位置・入力遅延の補正、重ね録り編集、自動カウントイン、歌詞追従は未実装。背景化・音声中断で録音終了。通常backupは音声・歌詞を含まない。実マイク・iPhoneの収録は本人確認が必要。 本人依頼のオリジナル「残響の住所」初稿1曲だけは公開同梱し、PWAでもファイル不要。旧歌詞は自分の下書きへ維持。歌詞のスクロールは手動。 Re-Rebirthは外部比較リンクのみ。保存棚・時計・録音は別、オフライン対象外。2026-10-23時点のコードはMIT、形式資料と例曲は別条件。コード・曲は同梱せず、音色採用・共通同期は未実装。 | 実装あり・実音評価は別<br>[Music/experiments/workbench/v1/README.md](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/README.md) / [Music/experiments/workbench/v1/src/app.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/app.js) / [Music/experiments/workbench/v1/src/performance.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/performance.js) / [Music/experiments/workbench/v1/src/performance-code.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/performance-code.js) / [Music/experiments/workbench/v1/src/groove-code.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/groove-code.js) / [Music/experiments/workbench/v1/src/slider-bridge.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/slider-bridge.js) / [Music/experiments/workbench/v1/scripts/local-workbench.mjs](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/scripts/local-workbench.mjs) / [Music/experiments/workbench/v1/src/session-backup.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/session-backup.js) / [Music/experiments/workbench/v1/src/pwa.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/pwa.js) / [Music/experiments/workbench/v1/src/offline-policy.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/offline-policy.js) / [Music/experiments/workbench/v1/src/live-code.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/live-code.js) / [Music/experiments/workbench/v1/src/live-plan.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/live-plan.js) / [Music/experiments/workbench/v1/src/library.json](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/library.json) / [Music/experiments/workbench/v1/src/patterns/minimal-techno-01.txt](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/patterns/minimal-techno-01.txt) / [Music/experiments/workbench/v1/src/minimal-playback.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/minimal-playback.js) / [Music/experiments/workbench/v1/src/musical-dice.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/musical-dice.js) / [Music/experiments/workbench/v1/src/instrument-voices.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/instrument-voices.js) / [Music/experiments/workbench/v1/src/vocal-lyrics.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/vocal-lyrics.js) / [Music/experiments/workbench/v1/src/vocal-booth.js](https://github.com/QuietBriony/Music/blob/main/experiments/workbench/v1/src/vocal-booth.js) |
| [Drum Floor](https://quietbriony.github.io/drum-floor/) | ノリ・休符・強弱を作るドラム専門の演奏面と候補生成器。<br>最初はマイクもMIDIも使わず、再生（SYNC/手動）でgrooveを試す。 | ブラウザ演奏／CLIのMIDI候補／明示有効化した時だけMIDI note出力。<br>SYNC受信だけでは再生・MIDI送信しない。MusicやDAWとのサンプル精度の同時演奏を保証するものではない。 | 実装あり・実音評価は別<br>[drum-floor/app.js](https://github.com/QuietBriony/drum-floor/blob/main/app.js) / [drum-floor/src/midi-output.js](https://github.com/QuietBriony/drum-floor/blob/main/src/midi-output.js) / [drum-floor/drum\_floor/midi.py](https://github.com/QuietBriony/drum-floor/blob/main/drum_floor/midi.py) |

### 静かに聴く — ピアノ / 水と映像

| 道具・入口 | 今できること／最初の一手 | 保存・境界 | 状態・実装根拠 |
|---|---|---|---|
| [Chill Session](https://quietbriony.github.io/chill/session.html) | ピアノと余白を中心に、ゆっくり変化する静かな演奏。<br>STARTでピアノを聴き、BASSで低音を重ねる。DRUMSは押したときだけオンラインで準備。もう一度押すとそのパートが抜ける。RadioとTrioの試聴メモは別々に開ける。 | ブラウザ演奏／quiet-piano recipeとsession文脈。<br>独立したactiveアプリ。汎用アンビエントに統一せず、長い休符とピアノの役割を残す。実音の好みの判定は別。 | 実装あり・実音評価は別<br>[chill/session.html](https://github.com/QuietBriony/chill/blob/main/session.html) / [chill/engine.js](https://github.com/QuietBriony/chill/blob/main/engine.js) / [chill/AGENTS.md](https://github.com/QuietBriony/chill/blob/main/AGENTS.md) |
| [Namima](https://quietbriony.github.io/namima/) | 水・庭・穏やかな空気のための、映像付きアンビエント。<br>景色を選ぶ／次の景色 → Tap to start → なぞって音をつなぐ。おまかせは押すとすぐ景色が変わり、約30〜40秒で巡る。ほかのプレイヤーは止めて比較する。 | ブラウザの音・映像／安全なmoodの翻訳。<br>同じrepoのオフライン周波数レンダーとは別物。暗いアシッドや強い低域を既定音へ混ぜない。 | 実装あり・実音評価は別<br>[namima/audio.js](https://github.com/QuietBriony/namima/blob/main/audio.js) / [namima/sketch.js](https://github.com/QuietBriony/namima/blob/main/sketch.js) / [namima/music-session-adapter.js](https://github.com/QuietBriony/namima/blob/main/music-session-adapter.js) |

### 作品を残す・次の段取りを決める

| 道具・入口 | 今できること／最初の一手 | 保存・境界 | 状態・実装根拠 |
|---|---|---|---|
| [Lyric Lab](../lyric-lab.html) | 詩や断片、推敲の履歴、声と音のメモを残す歌詞棚。童謡・ロック・ラップを選んで、歌ったときの言葉と音源のリンクに戻れます。<br>「＋ 言葉を置く」から「基本の型」を開きます。一行だけならそのまま本文へ。練習するときは一覧から詩を開き「歌う」へ。 | 詩・追記・推敲履歴／歌詞と録音リンク／歌詞TXT／二行の譜割り・交代練習MIDI・歌声スタジオ用ファイル／AI相談文・制作メモ。<br>端末で選んだ音声は曲を開いている間だけ使い、録音・送信しません。歌詞と保存したリンクはこのブラウザに残り、Cloudflare版では同期キーで非公開の棚に同期できます。GitHub Pagesは端末保存のみです。 | 実装あり・実音評価は別<br>[Music/lyric-lab.js](https://github.com/QuietBriony/Music/blob/main/lyric-lab.js) / [Music/lyric-singing.js](https://github.com/QuietBriony/Music/blob/main/lyric-singing.js) / [Music/docs/LYRIC-LAB-USAGE.md](https://github.com/QuietBriony/Music/blob/main/docs/LYRIC-LAB-USAGE.md) / [Music/functions/api/lyric-drafts.js](https://github.com/QuietBriony/Music/blob/main/functions/api/lyric-drafts.js) |
| [OpenClaw Desk](https://quietbriony.github.io/openclaw/) | SYNCを読み、次の行き先・確認待ち・候補の段取りを見る制作卓。<br>Core RigかFMでSYNC → 同じブラウザのDeskでlatest packetを確認。 | review・routing案・人間が実行するコマンドの提示。<br>このrepoのDeskは音を出さず、機材操作・REC・upload・mergeを自動実行しない。汎用OpenClaw製品の説明ではない。 | 実装あり・実音評価は別<br>[openclaw/index.html](https://github.com/QuietBriony/openclaw/blob/main/index.html) / [openclaw/README.md](https://github.com/QuietBriony/openclaw/blob/main/README.md) / [openclaw/AGENTS.md](https://github.com/QuietBriony/openclaw/blob/main/AGENTS.md) |

### PCで作る・仕上げる・渡す

| 道具・入口 | 今できること／最初の一手 | 保存・境界 | 状態・実装根拠 |
|---|---|---|---|
| [ACE-Step 制作レーン](https://github.com/QuietBriony/Music/blob/main/docs/ACE-STEP-WORKFLOW.md) | スタイル文や歌詞から固定音声の候補を作り、人が選ぶオフライン制作。<br>既存のHAZAMA制作レシピを読む。実行PC・model・出力先を確認してから別途生成する。 | 生成音声／seed・prompt・採用判断。HAZAMA Still Movingの制作実績あり。<br>Band RoomのAI再現とは別の生成方式。GPU・model download・生成はこの入口から開始しない。生成物のYouTube公開実績は未確認。 | 手動工程・環境確認<br>[Music/docs/HAZAMA-STILL-MOVING-ACESTEP.md](https://github.com/QuietBriony/Music/blob/main/docs/HAZAMA-STILL-MOVING-ACESTEP.md) / [Music/config/external-dependencies.json](https://github.com/QuietBriony/Music/blob/main/config/external-dependencies.json) |
| [周波数・IDMレンダー / iPhone受け渡し](https://github.com/QuietBriony/namima/blob/main/README.md) | 周波数・ドローン・深いビートの実験を固定ファイルとして作る、別系統のPythonレーン。<br>namimaのREADMEでcandidate境界と依存を確認。出力先を明示して試作する。 | WAV／ffmpeg利用時のiPhone用M4A／seed・SHA-256付きhandoff。専用調律向けMIDIも別モジュールにある。<br>ブラウザNamimaへ未接続。依存・保存先・調律音源は環境確認が必要。M4A作成はDrive同期完了やYouTube公開を意味しない。 | 候補・要検証<br>[namima/src/namima/deliver.py](https://github.com/QuietBriony/namima/blob/main/src/namima/deliver.py) / [namima/src/namima/idm\_ambient.py](https://github.com/QuietBriony/namima/blob/main/src/namima/idm_ambient.py) / [namima/src/namima/solfeggio\_composer.py](https://github.com/QuietBriony/namima/blob/main/src/namima/solfeggio_composer.py) / [namima/src/namima/midi\_export.py](https://github.com/QuietBriony/namima/blob/main/src/namima/midi_export.py) / [namima/src/namima/hazama\_release.py](https://github.com/QuietBriony/namima/blob/main/src/namima/hazama_release.py) |
| [素材解析・stems・AI再現の制作CLI](https://github.com/QuietBriony/Music/blob/main/docs/WORKER-GAMING-RUNBOOK.md) | 既存素材の解析・パート分離・再現候補・DAW受け渡しを支える制作スクリプト群。<br>runbookで対象コマンドとmachine capabilityを確認。重い処理は別途明示して実行する。 | repo外のworker-output／解析metadata／stemsや再現候補。<br>データを作るレーンで、公開runtimeの自動更新器ではない。未採用候補を既存曲へ上書きしない。 | 手動工程・環境確認<br>[Music/scripts/worker-gaming-pipeline.py](https://github.com/QuietBriony/Music/blob/main/scripts/worker-gaming-pipeline.py) / [Music/scripts/render-bandroom-ai-recreation.py](https://github.com/QuietBriony/Music/blob/main/scripts/render-bandroom-ai-recreation.py) / [Music/docs/BAND-ROOM-AI-RECREATION-GROWTH-LOOP.md](https://github.com/QuietBriony/Music/blob/main/docs/BAND-ROOM-AI-RECREATION-GROWTH-LOOP.md) |
| [Sonar / NI / MIDI・機材](https://github.com/QuietBriony/Music/blob/main/docs/MUSIC-STACK-SYSTEM-MANUAL.md#daw) | MIDIを目で直し、好きな音源で鳴らし、人の演奏とmixを仕上げる場所。<br>音声かMIDIを一つ持ち込み、Sonarの1トラックで確認。実機接続はprivate台帳から別途確認。 | DAW project／MIDI／採用音色の設定／mix・master。<br>MIDIだけではNI preset・303 slide・microtuning・音色は再現されない。M32等のノブ割当やEP-133への書込みを自動化しない。 | 手動工程・環境確認<br>[Music/docs/DAW-INTEGRATION.md](https://github.com/QuietBriony/Music/blob/main/docs/DAW-INTEGRATION.md) / [Music/docs/EP133-KOII-BANDROOM-WORKFLOW.md](https://github.com/QuietBriony/Music/blob/main/docs/EP133-KOII-BANDROOM-WORKFLOW.md) / [Music/references/studiopc-sonar-ni-reference.json](https://github.com/QuietBriony/Music/blob/main/references/studiopc-sonar-ni-reference.json) |
| [保存・動画化・YouTube公開](https://github.com/QuietBriony/Music/blob/main/docs/MUSIC-STACK-SYSTEM-MANUAL.md#delivery) | 採用音源を聴ける形で保存し、動画・説明・権利確認を揃えて公開担当へ渡す。<br>masterとiPhone試聴版、制作メモを一組にして保存。公開先と権限は公開担当へ確認する。 | 受け渡し一式。公開URLは実際の公開確認後に記録。<br>現行YouTubeの制作方式・投稿済み曲・upload権限は今回未監査。Gitの同期や音源生成だけでは投稿されない。 | 手動工程・環境確認<br>[Music/docs/PRODUCTION-PATH.md](https://github.com/QuietBriony/Music/blob/main/docs/PRODUCTION-PATH.md) / [Music/docs/MUSIC-STACK-SYSTEM-MANUAL.md](https://github.com/QuietBriony/Music/blob/main/docs/MUSIC-STACK-SYSTEM-MANUAL.md) |

### 試奏する・設計を保管する

| 道具・入口 | 今できること／最初の一手 | 保存・境界 | 状態・実装根拠 |
|---|---|---|---|
| [ベース・ドラム・ギターの音を比較](../band-room.html#br-rhythm-audition) | ベースの低音、ドラム一打の余韻、3人の合奏を新旧の音で比較。ギター一本の比較と従来の8小節試奏も同じ画面に。<br>ベース・ドラムの比較を準備 → 聴くパートを選ぶ → 新しい音で聴く／これまでの音で聴く。 | 15秒の単独／合奏比較。平均音量と音符をそろえ、録音取得なしで合成。ギターの録音比較だけは明示準備時に約0.41 MB取得。<br>新しい3楽器はARCB通常曲に採用済み。v417でベース・ドラムの打点を補正。原音の仕上げはsound mixのライブ／厚めで比較。読み込み中の選択も保持。比較の合奏ではギターを共通にしてベース・ドラムの差を確認。実iPhone聴感は継続。RECは通常曲で使用。 | 候補・要検証<br>[Music/audio/physical-band/rhythm-audition.mjs](https://github.com/QuietBriony/Music/blob/main/audio/physical-band/rhythm-audition.mjs) / [Music/audio/physical-band/rhythm-synthesis.mjs](https://github.com/QuietBriony/Music/blob/main/audio/physical-band/rhythm-synthesis.mjs) / [Music/audio/physical-band/guitar-audition.mjs](https://github.com/QuietBriony/Music/blob/main/audio/physical-band/guitar-audition.mjs) / [Music/audio/physical-band/electric-string.mjs](https://github.com/QuietBriony/Music/blob/main/audio/physical-band/electric-string.mjs) / [Music/docs/PHYSICAL-BAND-REHEARSAL.md](https://github.com/QuietBriony/Music/blob/main/docs/PHYSICAL-BAND-REHEARSAL.md) |
| [和声マップ＋アシッド演奏面](https://github.com/QuietBriony/Music/blob/main/docs/VISUAL-COMPOSER-PLAN.md) | Drums / Acid / Airを同じ時間軸で触り、ノリを固定しながら和声を溶かす小さな楽器。<br>既存部品と不足分の設計を見る。まず機材なしの8小節を完成条件にする。 | 計画: session JSON＋MIDI＋音色・調律・slide等の受け渡しメモ。<br>まだ演奏画面はない。Sonarの代替DAWは作らず、既存音源の既定動作も変更しない。 | 未実装・設計のみ<br>[Music/docs/VISUAL-COMPOSER-PLAN.md](https://github.com/QuietBriony/Music/blob/main/docs/VISUAL-COMPOSER-PLAN.md) / [drum-floor/src/midi-output.js](https://github.com/QuietBriony/drum-floor/blob/main/src/midi-output.js) / [Music/band-room.js](https://github.com/QuietBriony/Music/blob/main/band-room.js) |
<!-- stack-tools:end -->

## 3. 好きな音へ進むための、最初の3回

### 1回目・15分 — アシッドを触り、何が好みか知る

1. ほかの音楽アプリを止め、[Core Rig](../index.html)だけ開く。
2. START。AUTO MIXを手動へ切り替え、CULTのACIDを選ぶ。
3. まず一つのfaderだけ変え、元へ戻す。音量と、音数・質感の変化を分ける。
4. 60–90秒で「残す1点／削る1点」を書く。気に入った時点でSYNC、録りたい時だけREC。
5. 再生を止めて[Drum Floor](https://quietbriony.github.io/drum-floor/)を単独で比較。
   最初はMIC・MIDI不要。別アプリの同時演奏はまだ狙わない。

**到達点**: どの操作が密度・低域・空間を変えるか一つ説明でき、設定と録音を区別できる。
ACIDの選択だけで、求める303演奏やドープなノリが完成するとは扱いません。

### 2回目・15分 — 音を足さず、溶け方と余白を聴く

1. [Chill Session](https://quietbriony.github.io/chill/session.html)でピアノ中心に聴く。
2. 「音の数」「次の音までの間」「低音を保って上だけ変わる感じ」を分けてメモ。
3. 止めてから[Namima](https://quietbriony.github.io/namima/)と比較する。
4. テクノへ戻すときに残すのは、ピアノ音色そのものではなく、休符・共通音・ゆっくりした変化。

**到達点**: 「ジャズっぽい／普通」だけでなく、何が多いのか・何を固定したいのかを言える。
ソルフェジオ等の周波数は音素材・調律の設計として扱い、効能を採用理由にしません。

### 3回目・30分 — 一つだけ作品として残す

1. 候補を一つ選び、音声かMIDIのどちらを持ち出すか決める。
2. Sonarに一つの素材・一つの音源から入れる。最初から全ツールを接続しない。
3. 余白・展開・音色のうち一つだけ改善し、元と比較する。
4. masterと試聴版、制作メモを一組にする。「再び開いて同じ素材を聴ける」で完了。

**当面の完成単位は「もう一度開ける8小節＋短い試聴版」。**
同じネタを触る→比較→保存→開き直す、が一周するかで進捗を判断します。

<a id="daw"></a>
## 4. Sonar・NI・MIDI・機材の役割

Sonarは残します。MIDIの目視編集、音源選択、録音、編曲、mixを担い、
Music Stackはその前に「自分の好みをつかむ演奏面」と「素材の作り方」を担当します。
汎用ピアノロール・VSTホスト・DAW project管理の再実装は優先しません。

| 受け渡すもの | できること | それだけでは戻らないもの |
|---|---|---|
| WAV / M4A / WebM | 鳴った音を聴く・DAWに置く | 元のMIDI・ノブ・音源設定 |
| MIDI (.mid) | 対応する音源で音符・タイミング・強弱を再生 | NI preset、音色、音声、303固有slide/アクセントの意味 |
| SYNC JSON | genre・BPM・fader・review文脈を別アプリへ渡す | 録音、同一演奏の完全再生、別PCへの自動転送 |
| 音色・調律メモ | preset、CC割当、スケール等を再設定する手掛かり | 実際の音源が対応していない機能 |
| Sonar project | 対応プラグイン・素材が揃えば続きを編集 | 別PCにない音源・素材・配線・認証 |

- Band RoomのMIDI importは**先頭1小節・ドラム変換**。完成曲全体のピアノロール読込ではありません。
- Band Room MIDI OUTは**clock**、INはphrase/section操作。drum-floorの**note出力**と混同しません。
- namimaの専用周波数MIDIは、対応する`.tun` / `.scl`等を読み込んだ音源が前提。
  通常の12平均律音源でMIDIだけ再生しても同じ周波数にはなりません。
- ノブコントローラーやEP-133との実接続は、private `music-ops`の台帳・経路・確認日から判断。
  ここには現在の接続状態や個人の機材一覧を複製しません。
- 実機レーンは、PCだけで一周できた後に、鍵盤・ノブ→サンプラー→必要なら追加コントローラーの順。
  全ノブ対応や実機書込みが既に完成しているとは扱いません。

詳細: [DAW往復](DAW-INTEGRATION.md) / [EP-133 workflow](EP133-KOII-BANDROOM-WORKFLOW.md) /
[Sonar・NI比較用recipe](../references/studiopc-sonar-ni-reference.json)。

## 5. SYNCは何を統合しているか

`Core Rig / FMでSYNC → 同じブラウザのDeskで確認 → 必要なアプリを開いて手動START`。

同じoriginの`localStorage` / `BroadcastChannel`で設定metadataを受け渡します。
同じPCでも別ブラウザ・別profile・別port、まして別PCやiPhoneへは自動で共有されません。
必要な場合はJSONを明示的に持ち出して受け側へ渡します。
Lyric Labの認証付き作品棚同期は、これとは別のクラウド保存です。

**同期していないもの**: raw音声、サンプル、DAW transport、サンプル精度のclock、
録音開始、MIDI有効化、機材設定、YouTube公開、Gitの作業内容。
詳細は [SYNC manual](music-stack-sync-manual.md)。

<a id="delivery"></a>
## 6. 保存・iPhone・公開への出口

### 音声形式を揃える

- Core Rig / FMのREC: `audio/music-recorder.js`がブラウザ対応に応じM4AまたはWebMを選択。
- Band Room mix REC: WAVへの変換を試み、失敗時はM4A / WebMにfallback。
  stems packは各stemのM4A / WebMで、mix RECと同じ形式とは限りません。
- オフラインrenderer: WAVを作成。`namima.deliver`はffmpeg利用時にM4Aと制作メモも作れます。
- WAVをiPhoneで聴けるかは保存場所・アプリ・codecに依存。日常試聴にはM4A/AAC版も用意し、
  masterは別に残す。拡張子だけの変更は変換ではありません。

根拠: [Music recorder](../audio/music-recorder.js) / [Band Room recorder](../band-room.js) /
[namima delivery](https://github.com/QuietBriony/namima/blob/main/src/namima/deliver.py)。

### 一曲の受け渡し単位

音声・DAW projectはGitの外へ。次の命名は**今後の推奨形**で、自動移動や既存作品の改名はしません。

```text
track-id/
  track-id-master.wav       採用音源
  track-id-iphone.m4a       試聴用（作成できた場合）
  track-id.mid              MIDIがある場合だけ
  track-id-session.json     recipe / seed / BPM等がある場合だけ
  track-id-handoff.md       出所・残す点・直す点・使用音源・公開判断
```

制作メモの最小項目: `track id / 元素材 / 生成方式 / seed・prompt / BPM・調律 /
使用音源・preset / 残す点 / 直す点 / 保存先 / 権利確認 / 公開状態`。
本当の保存先、個人のDriveリンク、非公開曲の情報はprivate側へ置きます。

具体的な読み解き方は[ネタの出自と再開ガイド](WORK-PROVENANCE-GUIDE.md)。
「同じ音の再生成」「WAVを磨く」「MIDIで演奏可能に再構成する」を分けます。
既存の納品catalog・本人のverdictを正本として保ち、optional private `music-ops/works/`
の制作ノートから、試聴・意図・親素材・不足・Sonarで触れる範囲・次の一手へ辿ります。
元スクリプト未発見や当時の環境不明を、再現可能・聴感合格と表示しません。

元のoffline生成器から編集素材へ進む実装候補として、namimaのパート別WAV出口を
[出自と再開ガイド](WORK-PROVENANCE-GUIDE.md)へ接続しました。
2026-09-08時点でPR #40のhuman merge待ち。master前の7partを扱うもので、
MIDI化・過去WAVの復元・Sonar実操作済みを意味しません。

Driveへ保存したことと、同期完了・iPhoneで再生確認・YouTube公開は別々に確認します。
既存の公開担当との連携、投稿権限、どの動画がACE産かは今回未監査。
公開担当へmaster・試聴版・制作メモを渡し、必要な権利・公開設定を確認してから投稿する工程です。
音源の外部uploadや公開先の変更は、このガイドを読んだだけでは実行しません。
対象ファイル・保存先・共有範囲を確認した個別の作業として扱います。

## 7. どの文書を信じ、何を残すか

| 知りたいこと | 正本 | 他の文書の扱い |
|---|---|---|
| 今日どれを使うか | [Listen](../listen.html)＋このmanual | 詳細説明は個別manualへ |
| 道具の役割・入口・実装根拠 | [機能台帳JSON](../config/music-stack-tools.json) | HTMLと上の表は生成された表示 |
| repoの責任・連携境界 | [Integration Index](music-stack-integration-index.md) → [Protocol](music-orchestra-protocol.md) / schema | 音を一つに混ぜる命令ではない |
| 次に実装すること | [BACKLOG](autonomy/BACKLOG.md) | 昔のNext PR Planを直接実行しない |
| 何を変更・出荷・検証したか | [SESSION-LEDGER](autonomy/SESSION-LEDGER.md)＋Git | 静的テストと人間の試聴は区別 |
| 実機・現在の配線・PC状態 | private `music-ops`のcanonical JSON | public Musicの一般図や過去chatは現状証明ではない |
| 音源・DAW project・公開履歴 | Git外の制作物とprivate運用記録 | SYNCやGit commitだけでは保存・公開完了にならない |

`test` / `namima-lab`は過去のアイデア棚。active runtimeを増やすために復活させません。
過去のdirection / roadmapは背景資料として残し、現行入口から最新の役割・BACKLOGへ案内します。

### 今回の棚卸しの範囲と残る未確認

- 読んだ範囲: active 5 repoの入口・契約・主要実装、Musicの制作CLIとrecipe、
  namimaのオフライン制作・delivery、private運用台帳の責任境界。
- 個々の既存音源の全件試聴、Git外の全ファイルの所在・重複・採用判定は未実施。
  未採用音源の削除や移動はしていません。
- 初回の納品レーンと出自の照合はprivate制作ノートへ接続。保存物に対応する元script・
  入力guide・stemが揃うかを個別に表示し、既存catalogとverdictは保持しています。
- 全道具の実音品質、実iPhone、実機MIDI、別PC・Driveの同期、認証・公開状態は別の確認項目。
- 次の順序: **この入口で一周する → private制作ノートで元データを回収・比較 → 8小節の視覚的楽器**。

## 8. 次に作るもの／作らないもの

[和声マップ＋アシッド演奏面の設計](VISUAL-COMPOSER-PLAN.md)に既存部品と不足分を整理しました。
「無段階」はコードを無秩序に増やすことではなく、拍の芯を保ち、共通音・余白・音色の移り方を連続させる方針。
写真の教材からは一般的な和声関係の可視化を学び、図や教材本文はコピーしません。

当面作らないもの: 新DAW、新VSTホスト、6つ目の管理アプリ、全機材の自動設定、
各repoを常時同時演奏する巨大エンジン、無人公開システム。

### このガイドを古くしない更新手順

1. 実装・個別manualを確認し、`config/music-stack-tools.json`の該当項目と確認日を更新。
2. `node scripts/render-stack-guide.mjs --write`でListenと本manualの一覧だけ再生成。
3. `node scripts/check-music-stack-guide.mjs`で入口・根拠・表示のズレを確認。
4. `node scripts/stack-check.mjs`で全体検証。音が変わる作業は人間の試聴を別に残す。

新しい道具は「何に使う／最初の一手／何が残る／まだできないこと」を台帳に書ける時だけ入口へ足します。

private制作ノートは道具IDと作業の役割だけを保持し、道具名・URL・statusはこのJSONから
読み込みます。道具の説明を変えたらprivate表示も再生成して保存先へ反映するため、
private `music-ops/works/check-works.mjs`で表示の鮮度・対応ID・ローカル保存を一括確認します。
コマンドの実パス・hostはprivate `works/README.md`を参照。一般のstack-checkには
非公開素材の読込を追加せず、public cloneやCIにprivate情報・アクセスを要求しません。

この整合性検証は音質や公開の審査ではありません。次の完成基準は引き続き、
本人が選んだ一つのネタを、素材と設定を保った別版として開き直せることです。
