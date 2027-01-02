# Backlog — music-stack

自律開発の作業待ち行列。新しい session はここから次の仕事を取る。
散在していた残課題（`USER-NOTES-MEMO.md` / `CODEX-HANDOFF.md` /
`music-stack-integration-index.md` §6-7）を統合した単一の正本。

## 使い方

- **取る**: `priority` 上位で、この session で完了でき、`human-gate` を踏める item を選ぶ。
- **追記**: 作業中に見つけた新タスクは末尾の優先度節に `BL-xxx` で追加。
- **閉じる**: 完了したら item を `## Done` へ移し、`SESSION-LEDGER.md` に記録。

## 共同開発の claim ルール（Claude / Codex 並走時）

Claude と Codex が同時に回す前提。item の取り合いと shared file 衝突を防ぐ:

1. **claim**: item を取ったら `status: wip — <agent> <date>` 行を item に足し、
   その 1 行だけを即 commit + push（例: `docs(music): claim BL-009`）。
2. 他エージェントは `git pull --ff-only` で claim を見てから別 item を取る。
3. `status` 行が無い item は open。完了したら item を `## Done` へ move。
4. 同じ repo / 同じファイルを 2 エージェントで触らない。repo 単位で割れば
   並列で衝突しない（詳細は `docs/COLLAB-CLAUDE-AND-CODEX.md`）。
5. このファイルと `SESSION-LEDGER.md` は作業前後に `git pull --ff-only`。
   衝突したら両者の意図を残して rebase 解決。

## item スキーマ

```
### BL-00X — タイトル
- priority : P0 | P1 | P2 | icebox
- repo     : Music | chill | drum-floor | namima | openclaw | stack
- scope    : docs | non-engine-code | runtime | engine | cross-repo | verify
- agent    : claude | codex | either | human
- human-gate: yes | no
- status   : open | wip — <agent> <date> | done  （省略時は open）
- source   : 出所
- detail   : 説明（完了条件を含む）
```

---

## 実機待ち（公開済み・実機確認待ちの一本化）

2026-11-16 棚卸し。2026-09-23以降のSESSION-LEDGERから、公開済みで実iPhone／iPad・実楽器・実マイクの
確認が残る機能を重複なしで集めた。詳細は該当itemと台帳の各版の記録を参照する。

### 本人に頼む3件（この順）

1. **練習PWAの調弦**（BL-053）: 実楽器で針と音名が出て残るか。○ OKが安定した後に次の弦へ自動で進むか（v15／v19／v37）。
2. **安里屋ゆんたの工工四追従**（BL-053）: 三線の実音で内蔵工工四が1音ずつ進むか。同じ音の弾き直しを取りこぼさないか（v38／v39）。
3. **Lyric Lab notebookへの書き込み**（BL-054）: iPhoneで1回メモか改訂を保存し、開き直して残っているか（v444／v445）。

### それ以外（問題の報告がなければ採用扱い）

2026-10-28の本人方針（本番へ出してからPWAで聴く・試す）により、下記は公開済みのまま採用として扱う。
不具合や違和感の報告があった機能だけを調整する。聴感の判定は、本人の基準を聞いたうえでAIが推論で埋め、
「AI判定（本人委任）」と明記する。本人の言葉は原文のまま区別する。

- 練習PWA（BL-053）: ギターの和音ストローク判定と入力補正（v20／v28）、11曲の動画連動コード送り（推定の目安、v8〜v34）、
  三線教材画面のiPhone全幅・横向き（v35／v36）、歌詞付き内蔵工工四（てぃんさぐぬ花 v22、月ぬ美しゃ v41）、
  1曲練習の流れ（v31）、更新の案内とマイク許可（v40）、オフライン起動（v29／v31／v36）。
- Band Room（BL-050／BL-051、休止中）: Human Flyの3版と303・電子ドラム・声のecho（v441〜v443）、Dub（v435〜v437。v434は本人が「音を止めるだけで面白くない」と不採用→v435で再構成）、
  仮ミックスの原音直接再生・軽いマスタリング・パート別カラオケ（v422〜v428）、ARCBの新しい弦・ドラムとAI採譜の補正
  （v407〜v431）の実iPhoneでの負荷と出音、更新確認と開始エラーの表示（v438）。
- 試奏台 `experiments/workbench/`（BL-049、休止中）: ホーム画面追加・音の端末保存・機内モード、FILE／BPMとJSONの持ち運び
  （2026-09-30）、303×2＋909とStrudelの共通時計（2026-10-12）、LIVE／AUTO・アンビエント、Minimal Techno 01・
  Afterimage Synth、歌詞表示と声のテイク録音（実マイク、2026-10-12〜13）、音色保存と上部の再生・音量（2026-10-23／27）。
- Namima v13／v14: 景色5種・波紋・映像切替のiPhone表示と操作感。
- Band Room ARCB（v403〜v406）: ドラム測定、再生負荷の修正、physical bandの試奏、公開ページ一覧。
- Listen: 先頭の「4つの遊び方」（2026-10-28、390px幅のブラウザでのみ確認）。
- 確認済みで外したもの: Band Roomのパート別再生の残響レートエラー（v439／v440）。本人がiPhoneでDub再生成功を確認（v441の記録）。

2026-09-23より前からの本人待ち（BL-003／004／022／026／028／031／041／048）は、ここで採用扱いにせず各itemの条件のまま残す。

---

## P1

### BL-056 — 全アプリの磨き直し（入口・始めやすさ・止めやすさ・音・重さ・見た目）
- priority : P1
- repo     : stack（Music / chill / drum-floor / namima / openclaw）
- scope    : non-engine-code / runtime / verify
- agent    : claude
- human-gate: no（2027-01-02 本人「Music系のアプリ　全面改訂　今のopusでできる磨き回して」「OK、公開まで任せる」。検査に全部通った物は既存の本番へ出してよい）
- status   : wip — claude 2027-01-02
- source   : 2027-01-02 本人の依頼
- detail   : この間、Codexは5 repoの公開アプリのruntimeを変えない。BL-050／051／053のCodexのclaimは残し、そこへ入る変更はこのitemで記録する
  全アプリを390px幅のWebKitと1280px幅で点検し、効き目の大きい順に直す。アプリの役割、手動開始、metadata-onlyの境界は維持。曲・歌詞・音源・新しい公開先は足さない。
  完了条件: 5 repo一括検査が0 BAD、公開版の反映確認、各repoの変更と戻し方をSESSION-LEDGERへ記録。実iPhoneの聴感は本人の試聴で判断。

### BL-053 — 練習PWA（ギター・三線）の実機確認と販売準備
- priority : P1
- repo     : Music
- scope    : non-engine-code / verify
- agent    : codex
- human-gate: yes（実iPad／iPhone・実楽器の確認と、販売準備の方針は本人）
- status   : wip — codex 2026-10-28（初版）〜2026-11-15（v41）の作業実績から2026-11-16の棚卸しでClaudeが代理登録（Codexは同じ内容を別IDで登録しない）。v43（2026-11-17）を既存本番へ公開済み
- source   : 2026-10-28 本人「とりあえず作ってみる」（ギターと三線の練習PWA初版）、2026-11-06 `docs/PRACTICE-READINESS.md`（販売に向けて）
- update 2026-11-19（本人の決定）: Claude の「練習アプリの YouTube 規約対応（規約へのリンクとプライバシーポリシー）を次の版で入れるか」に、本人「４　入れる」。依頼文は`docs/autonomy/BL-053-youtube-terms-handoff.md`（利用規約とプライバシーポリシーのページ、使い始める前の同意、あわせて子ども向け設定の確認・三線の動画の大きさ・隠れたままの再生）。ChordU 由来の11コースの扱いは本人の返事待ち。
- update 2026-11-17（v44・v45 公開）: Codex が v44（PR #550：BL-053-v44-handoff の修正。一行反復が手動の歌詞で消える件・収録歌詞の写し・安波節2行目の間奏・横向きの反復ボタン・出典の記録）と v45（PR #551：全画面の前の行／次の行、読みの表示、行替えや反復でマイクを止めない、直前の音と○ OKの表示、「小さな音を拾う」）を公開。本番は v45。Claude の読み取りレビュー（2026-11-19）で依頼文の項目はすべて対応済み、目立つ不具合なし、practice の検査10本 PASS。残った小さい点（フッターの版、安波節のリンク名、AGENTS.md と許可の記録の言い回し、書き写しの誤り1件）は YouTube 規約対応の依頼文に同梱。v45 の新機能は本人の指示によるが、原文の記録はない。横向きの電話の表示と「小さな音を拾う」は実機で未確認。
- update 2026-11-17（v42・v43 公開）: worker の Codex アプリの練習PWAスレッドが、v42（PR #547：てぃんさぐぬ花・月ぬ美しゃの伝承歌詞1〜3番。安里屋ゆんたは内蔵の節に合う裏付けがなく歌詞なしのまま）と v43（PR #548：安波節の歌詞付き内蔵工工四、赤田首里殿内・谷茶前節の読みもの、一行反復）を公開。pages.dev と GitHub Pages は v43（c3aceb6）で一致。新しい3曲の歌詞は、Codex の質問への本人の答え「3曲の伝承歌詞も収録してOK」による（AGENTS.md 決まり3の例外に原文つき）。Claude の独立レビュー（権利・コード・本番・依頼文の4観点）で must-fix は無し。直す点（一行反復が手動の歌詞で消え収録歌詞の写しが端末に残る、安波節2行目の反復に間奏が入る、横向きの電話で反復ボタンが隠れる、安波節・谷茶前節・赤田首里殿内の出典の記録）は v44 の依頼文`docs/autonomy/BL-053-v44-handoff.md`にまとめた。権利の文書は v43 の本数に更新済み。実機（iPhone・三線）の確認はまだ。
- update 2026-11-17（本人の選択）: 「1で、民謡の伴走から進めて」。伴走（歌詞付きの内蔵工工四を、弾いた音をマイクで聞きながら進める）は、本人の作業なしで作れる民謡で広げる。近現代の曲は、いまどおり先生の動画で練習する。本人から「私が、なにか耳コピできなかんじでやるの？」と確認があり、本人に耳コピや譜面の打ち込みを求める案はとらない。安里屋ゆんたの伝承の歌詞は、いまの内蔵譜（宮良長包の節）に合うかの確認から始める（`docs/PRACTICE-MATERIALS-RIGHTS.md` 2章）。歌詞を足すときは、曲ごとに本人の明示の許可を取り、AGENTS.mdの決まり3の例外と出所記録の両方に書く（いまの4曲分も、AGENTS.mdの例外にはまだ載っていない。同文書2章）。v42の依頼文は`docs/autonomy/BL-053-minyo-handoff.md`（worker の Codex アプリの練習PWAスレッドへ、本人が自分の言葉の許可と一緒に送る）。
- update 2026-11-17（本人がほしい流れ）: 「工工四　つくって、歌詞併記　が　三線はほしいやつ」「ギターはコード練習　しながら　タブ譜　歌詞　みれたら、上記　三線　のほしいながれに近い感じかな？」「音で判定して、伴走する感じ？」。Claudeの読み：三線もギターも、譜面（工工四／コード図とタブ）と歌詞を一つの画面に出し、弾いた音を端末の中で聞いて進む流れを、遊ぶ用の目標の案とする（合うまで待つ形か、止まらずに一緒に進む形かは、遊んで確かめる）。いまある部分と足りない部分は`docs/PRACTICE-MATERIALS-RIGHTS.md` 8章。動画の曲では、YouTubeの再生ボタンでいつでも続きを見られるようにし、YouTubeの音は判定に使わない。
- update 2026-11-17（本人の方針）: 「売るよりは、楽しく使う優先にしよう。売るなら、こう　って定義はしていいね。今は遊ぶの最優先」。11/16の「先に足場を固める」より優先する。販売の準備（初心者の試用・支払・購入後サポート）は後回しにする。教材の権利の棚卸しと、売るときの条件の定義は`docs/PRACTICE-MATERIALS-RIGHTS.md`に置き、権利の整理のために公開版を変えることはしない。本人が決めること（急がない、同文書1章）：YouTubeの規約がいまの公開版にも求めるもの（YouTube利用規約へのリンクとプライバシーポリシーは無料の公開版でも未対応。ほかに子ども向け設定の確認、三線の動画の大きさ〔計算では200×200pxに少し足りない、実機は未確認〕、隠れたまま再生が再開する経路。同文書3章）、ChordU由来のコード列11コースの扱い、Apple Musicの本人のプレイリストへのリンク、宮里英克教室のPDFへの直接リンク、READMEのライセンス欄とCC部分の関係。完了条件の「販売準備の方針」は、この方針（いまは遊ぶのが最優先、売るときは定義だけ）とする。実機待ちの1・2は遊ぶための確認として残し、機能の追加は引き続き本人が遊んで出た要望と実機報告を起点にする。
- update 2026-11-16（本人の方針）: 販売を目指す前提で「先に足場を固める」を本人が選択。実機確認（実機待ちの1・2）、教材の権利整理（先生の動画・PDFの埋め込みとリンク、内蔵工工四の出典）、初心者1人の試用を先に行う。その間の機能追加は本人の実機報告を起点に絞り、新しい曲・機能を先回りで増やさない。
- detail   : `practice/`の独立PWA（専用cache `music-practice-vN`、rootの`hazama-fm-*`とは別）。
  v1（2026-10-28）からv41（2026-11-15）まで、`practice/`へ45 commit。既存本番の`practice/sw.js`が
  `music-practice-v41`を返すことを2026-11-16に確認。各版の内容はSESSION-LEDGER上部の「練習PWA vN」の記録、
  使い方は`docs/PRACTICE.md`、販売前の状態表は`docs/PRACTICE-READINESS.md`。
  公開済みの主な範囲: 調弦（針・音名の保持、○ OK後の次の弦への自動送り）、ギターの和音判定と11曲のコード送り
  （多くは推定の目安）、三線の内蔵工工四（てぃんさぐぬ花・月ぬ美しゃの各1節は歌詞付き、安里屋ゆんたは歌詞なしの
  基礎練習版）と教材動画、1曲練習、PWA更新とマイク許可の案内。
  残る確認: 実iPad／iPhone・実楽器での音判定（取りこぼし、間違った音での進行、余韻の二重判定、歌声や動画の音の混入、
  画面回転、マイク許可の拒否と復帰）。合成信号の回帰試験とは区別する。本人に頼む2件は上の「実機待ち」1・2。
  販売準備は本人の方針待ちで、未決として記録する（この棚卸しでは決めない）: 画面に埋め込む先生の教材動画・PDFと、
  内蔵工工四の出典の提供条件・権利、実際の初心者による試用、支払方法と購入後サポート。
  完了条件: 実機待ち1・2の結果を反映し、販売準備の方針を本人が決めた時点で、残りを個別itemへ分ける。

### BL-051 — 小さな楽器中核を作り直し、ロックからジャズへ
- priority : P1
- repo     : Music
- scope    : runtime / verify
- agent    : codex | claude
- human-gate: yes（2026-10-12本人が通常ARCBへの反映を明示指示。今回の昇格は承認済み、実iPhoneと聴感の判定は継続）
- status   : wip — codex 2026-10-12。v416で本人の明示指示により新3楽器を通常ARCBへ採用。v419は短いTABASCOのドラム全譜を回復。v420は原音と照合してギター351打点と5和音を補正。v421は原音ライブを個別EQ・声FX前で合流。v422は本人が公開承認した仮ミックス7曲を原音の通常入口から直接再生し、パート別／AIを明確化。打点単位の和音再分析と合奏測定へ進めた。本人の聴感・実iPhoneと完全な採譜は継続
- source   : 2026-10-01本人の物理モデル参考画像、ロック→ジャズ、旧アプリ整理・archive承認
- detail   : `audio/physical-band/`を既存Band Room内の任意試奏として実装。
  2026-10-01に8小節の候補まで実装済み。
  弦DSP／原創rock+jazz score／Workerレンダー／3 source同期／準備取消・停止を分離。
  元のBand Room採譜、drum-floor pocket、chillの余白と奏法を入力のエッセンスとして残す。
  正本は`docs/PHYSICAL-BAND-REHEARSAL.md`。写真の多楽器精密モデルの達成は主張しない。
  2026-10-11: 本人の「まだギター／バンドに聴こえない」を受け、採譜から切り離した10.8秒の一本比較へ方針を絞る。
  既存録音4音（CC BY 3.0、固定CDN、hash照合）と現行弦合成を同じクランチ／平均音量で比較。ARCBへ録音音源を昇格させる前に本人が音源の差を判定する。
  本人が試奏を「全然前よりいい」と評価し、「そのままARBC再現」を指示したため昇格gateを通過。
  v407で7曲の既存schedulerへ音源adapterを接続、3音色の共通アンプと既存RECを使用。
  v408で短音の強制muteとbass gate上限を除去、和音単位の弦のサステインと次音の減衰、drum余韻、共通room／空気感35%を追加。
  v409は本人の全体音感の補正指示を受け、実post-masterの原音伴奏／新合奏で帯域・音量・余韻を確認。採譜時計と途中seekを修正。詳細は`docs/ARCB-MIX-MEASUREMENT.md`。
  Radiohead／レッチリ的な輪郭・打感を方向性とする。実iPhone負荷と完全な音高・和音・奏法の一致は未達。
  v410は既存採譜の空白小節のfallbackを停止し、未採譜melodyを明示。Sisterの薄い区間の実REC差とsoloの休み・復帰を確認。
  BL-050の採譜忠実度の改善は継続する。
  2026-11-16（棚卸し）: `band-room.js`は2026-10-28（v443）、`audio/physical-band/`は2026-10-19以降commitなし。
  休止中。本人がBand Roomへ戻った時に再開する。既存claimは維持。

### BL-050 — Band Room AI 再現のパート別忠実度（原曲どおりに叩く・弾く）
- 2026-12-13 v468で全編の歌の準備に時間がかかる場合の同期を修正。打点数に加え、声とギターの開始位置を別々に確認する。
- 2026-12-13 v467で鍵盤を外し、録音、再合成、英語の歌い替えを同じ伴奏で比較できるようにした。実機で語尾と子音の聴こえ方を確認する。
- 2026-12-13 v466で録音と再合成の歌を同じ位置で比較できるようにした。ドラムの打点間の強弱、ベースの減衰、ギターと歌のバランスを調整。[測定と確認方法](../ARCB-MIX-MEASUREMENT.md)。
- update 2026-12-13: v464で通常AI再現を再開。7曲の実際の発音予約を4パートで検査し、ハイハット531打、ギター205打点、ベースとmelodyの静かな区間を補正。v465でインストの2曲を訂正し、Electric Sheepで誤って歌とした34音を削除。録音の歌とギターに再演を重ねる設定を追加。原音との完全一致や実機聴感の判定は含めない。
- update 2026-11-16（棚卸し）: `band-room.js`は2026-10-28（v443）以降commitなし。休止中で、本人がBand Roomへ戻った時に再開する。既存claimは維持。
  未mergeのbranch `codex/bandroom-part-fidelity`（2e4ad1f）のruntime修正（採譜済みdrumのcrashを区間頭の自動crashで上書きしない判定）はee02065（#413）で取り込み済み。同branchのVM回帰テストは#544（2026-11-16 merge、`scripts/check-band-room-transcribed-drums.mjs`、実カタログ7曲のcrash照合つき）で移植済み。
  同branchに残るのは測定script `scripts/measure-transcribed-retention.mjs` と基準JSON `docs/examples/tabasco-transcribed-retention.json`（9/28時点のruntime SHAに紐づく）だけ。branchを閉じるかは本人判断。
- update 2026-10-26: Human Fly Dubの声をフレーズ単位で戻し、ギターの反響と応答させる。歌の間のreturn duckと反復ごとの左右移動。リズム経路・原音・AI採譜は維持。
- update 2026-10-26: 本人の空間・質感改善指示で、調和とDubの共通roomを短いdiffuse tailへ。声のsendを増やし直接音を保持。原音再現率と制作上の空間演出は別。AI採譜／bankはこの変更に含めない。
- update 2026-10-24: v434 Dubは本人が「止めるだけ」と評価。v435はbass/drumsを保ち、声・guitar・snareのfeedback/帯域/左右と2小節のrhythm versionへ再構成。操作合格と音楽的採用を分け、次は本人の聴感で判断。
- update 2026-10-24: v434は本人のDub展開指示で録音の短いループと5場面の抜き差しを追加。source全曲の時計を保持し、元の位置で合奏へ戻す。原曲・AI再現精度の改善とは別の編曲。
- update 2026-10-24: v433はDubの出し引きを原音の声の低下6箇所とother打点7箇所へ。常時echoを止め、語尾／打点だけ送る。ギターの胴鳴り、低音／ドラムを保持。原曲の分離・AI採譜の残件とは別に進める。
- update 2026-10-24: v432は本人指定のHuman Flyを、分離原音から任意のDub版へ。既存調和と同位置比較。AI採譜や原音の再現精度とは別の編曲で、BL-050の残件は継続。
- update 2026-10-23: v431はギター4曲26打点の単音リフを原音へ照合。固定和音による別音の重なりを抑える。声の無い安定区間だけに限定し、実native出力で悪化した3候補は不採用。残る多声採譜・奏法・音色は継続。
- update 2026-10-19: v430は5曲8音の追加releaseを原音と照合した休符で制限。採譜・保持音長・音色は維持。原曲の一律低中域削減案は21区間比較後に見送り。曖昧な音高・和音・休符、奏法と人の聴感は継続。
- update 2026-10-19: v429は原音と比べたAIベースの前出を−3 dBで抑える。さらにsourceがほぼ無音の最低velocity短音116を6曲から除外。残した譜面の各値・音色・余韻は維持。HAZAMAの専用試作入口を残し、Tabascoリンクからの意図しない露出を修正。BL-041の正式昇格gateは保持。
- update 2026-10-19: v428は共通の追加反射を−3.74 dB、直接音と収録済み余韻を保持。原音28区間／全7曲と比較。元の分離漏れは未解消。
- update 2026-10-19: v427は調和ミックスの声と高域・反射を原音28区間へ照合して控えめに修正。ライブの強弱と余韻、分離漏れの確認を継続。
- update 2026-10-19: v425で現存する仮ミックスの軽いEQと音量を合わせたA/B、各担当パートを消す練習ボタンを追加。分離漏れ・AI採譜・実iPhone／本人聴感は継続。
- update 2026-10-19: v426で分離パートを従来boostの手前から再ミックス。声とバンドの短い共通room、独立バランス、7曲のheadroomを検証。ライブ原音／AIは保持。残る分離漏れと採譜評価は継続。
- update 2026-10-18: v424でAIベースの3秒bufferによる長音の途切れを修正。原音を基準にした残る採譜／音色の評価は継続。
- priority : P1
- repo     : Music
- scope    : runtime / verify
- agent    : claude | codex
- human-gate: no（検証済みは merge。耳の判定は本人委任の測定判定、本人は違和感だけ上書き）
- status   : wip — codex 2026-09-29
- source   : 2026-09-23 owner「bandroom のパートごとの AI 完成させたい」
- detail   : 音色ではなく、各パートが原曲 stem に対して発音タイミング・強弱・音高と和音・構成で忠実になることを
  「完成」とする（2026-07-23 の音色凍結は維持）。正本は `docs/BAND-ROOM-PART-AI-BRIEF.md`。
  まず part-fidelity ハーネスで Human Fly drums の実例（snare 21/21・8 ms・r 0.83、kick 34/41・11 ms・
  r 0.66、hat 約 40 対 5）を再現し、Tabasco 7 曲 × 4 パートの baseline を取る。次に schedule-dump hook、
  行のない小節（stem エネルギーで判定）、section crash の重なり、クラスを見ない light 間引き、minor の無い
  コード名、2.3% 刻みの bpm_fit を順に直す。iPhone 予算（1 小節約 30 トリガー）と G-1〜G-7 を守る。
  tom / ride は新 voice にしない。HAZAMA と ui_hidden（BL-041）は対象外。

  2026-10-03 v411: 8分／16分の上下ストローク、ロック／響かせる／カッティング／パームミュートを追加。
  和音共通releaseと実post-amp波形、4区間のpost-master REC、7曲／seek／STOP／offlineを確認。
  既存bank・scoreを保ち、奏法は音符からの推定。採譜漏れ・多声音高／和音・原音の手の動きの推定は継続。
  証跡: `docs/ARCB-MIX-MEASUREMENT.md`、`docs/arcb-guitar-measurement-20261003.json`。

  v412はbass由来のguitar根音を原音otherから確かな234小節だけ補正。実solo RECの7区間を独立STFTで比較し、補正sourceの出た6区間のpitch-class分布差が縮小。和音の正答率ではなく、リフの途中変化と分離漏れ・採譜漏れは継続。全打点、強弱、bass/drums、音源と負荷予算を保持。

  2026-10-12 v417: bass打点249・同音再発音128、drums打点4,122・同時cymbal候補287を原音から補正。独立fluxとの18区間比較、通常7曲REC。原音live/dense切替で録音の強弱を保持。未採譜TABASCO drums、誤分類・音高・本人聴感は未完。

### BL-041 — HAZAMA を main Band selector へ昇格する実機判定
- priority : P1
- repo     : Music
- scope    : verify / runtime
- agent    : human
- human-gate: yes
- status   : wip — human gate AMBER 2026-08-11（v401再試聴・実mobile待ち）
- source   : 2026-08-01 Band Room playability / UI audit
- detail   : 現行は `?band=hazama` で01原音が既定。Listenの01/02 × 原音/AI 4ケースを
  desktop + real mobileで確認し、START一発、60–90秒の単調/ピーポー/途切れ、
  再生中の端末画面ロック→10秒→解除後の継続/復帰、HAZAMA→Tabasco切替時の
  原音mode/palette復帰を別々に判定する。2026-08-11 Surface / interface speakerでは
  START、ピーポーなし、途切れなし、画面復帰、Tabasco復帰は概ね○。ただし01/02 AIは
  「電子MIDI・短音が詰まり音楽になっていない」で音質×、02 AIの01 frames共有表示も
  見落とされた。iPhone Safari / PWA等の実mobileは未確認。v400で暫定表示とKARAOKE導線、
  02歌詞境界を改善。v401はarp + basslineのauthored基準配置を20–21発/bar、
  gate 0.82–0.86へ整理し、bass runtimeはそこから発音を減らすだけのauthored-rest候補。
  Surfaceとreal mobileでのレイヤー別再試聴合格後のみ`ui_hidden`を外す。
  自律ランで `ui_hidden` を外さない。
  2026-11-16（棚卸し）: 2026-08-11のAMBER以降、判定の記録なし。待っているのは実mobile（iPhone Safari／PWA）での01／02 × 原音／AI 4ケースの判定と、Surfaceでのレイヤー別再試聴。`ui_hidden`は維持。

### BL-035 — Band Room asset lane の契約 / provenance を一本化
- priority : P1
- repo     : Music
- scope    : docs / verify
- agent    : human（契約決定）+ codex | claude（反映）
- human-gate: yes
- source   : 2026-08-01 repo-wide CPU-only 5.6-sol audit
- detail   : AGENTS Rule 3 の「音源 / sample は追加しない」と、`presets/bands.json`・
  `BAND-ROOM-ADD-BAND.md` の stem/sample 追加手順が矛盾。現物は承認済み tracked audio
  790 file / 約216 MiB。既存 Band Room asset を grandfather する範囲と、ACE-Step / Suno
  生成物・model weight を常に repo 外とする境界を owner が確定し、provenance manifest、
  `.gitignore`、増分 guard に落とす。既存 asset の削除 / 再圧縮は本 item に含めない。
  2026-11-16（棚卸し）: AGENTS Rule 3には個別の例外3件（試奏台の909 4 WAV、歌詞初稿1件、仮ミックス7 M4A）が入った。待っているのは、既存Band Room assetを包括的に認める範囲と、生成物・model weightをrepo外とする境界の本人決定。

### BL-003 — 実車 / Bluetooth で hidden audio bridge を実機検証
- priority : P1
- repo     : Music
- scope    : verify
- agent    : human
- human-gate: yes
- source   : docs/USER-NOTES-MEMO.md（Band Room 車載音量）
- detail   : v145-v160 の hidden audio bridge / route badge / rearm は実装済み。
  残るは実車・BT 環境で車側 volume / track button にメディア音声として認識されるかの
  実機 validation。自律ランでは検証できない（人間が実機で確認）。
  2026-11-16（棚卸し）: 待っているのは、本人が実車とBluetoothで接続し、車側の音量・曲送りボタンでBand Roomをメディア音声として操作できるかの1回の確認。

### BL-022 — Hazama FM ブラウザ再生の音詰まり（同時起動音での負荷スパイク）
- priority : P1
- repo     : Music
- scope    : engine
- agent    : codex | claude
- human-gate: yes（修正 PR 後に試聴で体感確認）
- status   : wip — fix 1 (v187) + fix 2 (v340) 出荷済み。試聴確認待ち
- source   : user 観察（2026-05-18・Hazama FM ブラウザ再生が「重い・たまに詰まる」）
- detail   : **進捗（v340）**: 候補対策 (2) を実施 — fm.html 限定で AudioContext を
  放送モード生成（`latencyHint: "playback"` + `lookAhead 0.3`、Tone 直後の inline
  `Tone.setContext`）。engine.js 無改変・index.html (rig) は interactive のまま。
  user が Pages で同時起動音シーンを試聴し詰まり減を確認できれば done。
  **進捗（v187）**: 候補対策 (1) を実施 — pad `maxPolyphony` 64→24、
  `pianoMemory` 48→24 に capping（engine.js fm-94）。user が Pages で同時起動音
  シーンを試聴し、詰まり減を確認できれば done。まだ残る・voice steal が可聴なら
  cap 再調整か候補 (2) `Tone.context.lookAhead` 拡大 / `latencyHint: "playback"`。
  以下、当初調査メモ:
  複数音が同時起動するタイミングで音が詰まる体感。engine.js 調査では
  pad `PolySynth` が `maxPolyphony: 64`、`pianoMemory` が `48` と過大で、
  `randomHazeChord()` の `1n`/`2n` 長尺コードを 20+ 経路から鳴らすため、トリガが
  重なると発音数が積み上がり CPU スパイクになりうる。候補対策: (1) `maxPolyphony`
  を妥当値（pad / pianoMemory とも ~24 目安）へ下げ発音数の天井を作る（超過時は
  最古 voice steal・持続 pad ではほぼ不可聴）、(2) AudioContext `latencyHint:
  "playback"`（ラジオ用途で低レイテンシ不要・バッファ拡大でグリッチ耐性向上）。
  完了条件: 小 PR で出し、user が Pages の同時起動音シーンを試聴して詰まり減を確認。
  voice steal が可聴なら cap 値を上げ再調整。
  2026-11-16（棚卸し）: 待っているのは、本人がPagesのHazama FMで同時起動音の場面を聴き、v187／v340の後で詰まりが減ったかの判定。

### BL-028 — Hazama FM `addAcousticFunField` の常時 DSP 負荷 + light ゲート不在（監査由来・FM 領分）
- priority : P1
- repo     : Music
- scope    : engine（FM 領分: audio/genre-flavor.js — FM workstream 所有）
- agent    : codex | claude（FM workstream）
- human-gate: yes（出音キャラが変わるので試聴判定）
- status   : wip — v359 で light ゲート実装・merge 済（live preview 実測: AutoPanner 4→0 /
  Reverb 2→0 @ ?aiLight=1、guardrail HEAVY 行 22→18、4-lens adversarial review clean）。
  v360 で画面内トグル（⚙auto/🪶light/💎full・localStorage 永続・rebuild で即反映）も追加。弱端末試聴待ち
- source   : 2026-06-13 audio-overload 監査（Music repo 全体・1 クラス限定）。
  band-room 側の修正可能分は #353/v354・#352/v353・#355/v356（pumpGain leak）で決着済。
  本 item は監査の FM 領分 hand-off。詳細は `docs/CODEX-HANDOFF.md` の同日節を参照。
- detail   : `addAcousticFunField`（genre-flavor.js:1308）が `applyProductionGovernor`（:1322）
  経由で**全 genre build 経路**（295/298/320/1798/2052/2080/2580/2592/2918/2942/3270/3278）から
  無条件に呼ばれ、active genre ごとに常時稼働の DSP を 3 サブフィールド分積む:
  - addMonoLowAnchor（:1091）: oversample "2x" Distortion（sat）+ FMSynth
  - addOrbitalAirField（:1143）: 常時 Tone.Reverb + PingPongDelay + AutoPanner×2 `.start()` + FM/Metal/Noise
  - addNullZoneRefractions（:1219）: 常時 Tone.Reverb + oversample "2x" Distortion（fold）+ AutoPanner×2 `.start()` + FMSynth×2 + Noise
  正味 **+2 常時 Reverb / +4 起動済 AutoPanner（連続 LFO）/ +2 oversample "2x" Distortion**。
  core-overload 原則上、これらは master 接続中は trigger 有無に関わらず全 quantum を処理する。
  **leak ではない**（各 node は layer.synths に push 済 → genre 切替で teardownActive が dispose）。
  あくまで active 中の steady-state CPU コスト。加えて genre-flavor.js には device-tier /
  light-runtime ゲート概念が皆無（`light|lowPower|deviceTier|isMobile` grep clean）— gating は
  movement/会話 role による trigger 確率調整のみで、弱端末でも full stack を構築・稼働する。
  band-room の master が v353 で獲得した light ゲートのような逃げ道が FM 側に無い。
  推奨（FM workstream・未実行）: light/low-power ゲートで addAcousticFunField を skip か軽量変種に
  （2 Reverb → 共有 send 1 本、oversample → 無し、AutoPanner → 静的 Panner）。高価値は 2 常時
  Reverb と oversampling。light OFF 時は出音キャラ不変を厳守（原音/デフォルト挙動は変えない）。
  完了条件: FM workstream が light ゲートを実装 → user 試聴で弱端末の詰まり減を確認。
  2026-11-16（棚卸し）: 待っているのは、本人が弱い端末のHazama FMで🪶light（または`?aiLight=1`）にして、詰まりが減ったかの試聴判定。

### BL-046 — 既存作品・採用候補のprivate所在台帳
- priority : P1
- repo     : stack
- scope    : docs
- agent    : codex
- human-gate: yes（採用・削除・公開・外部保存先の変更は人間判断）
- status   : wip — claude 2026-09-23。16 packet全件に判定を記録（本人委任のAI判定・基準=Aphex Twin近さ＋本人の言葉があるものは原文）。◎0・△8・×4・対象外2。旧原本の回収と再現確認が残る
- source   : 2026-09-07 Music Stack owner guideの未確認範囲
- detail   : Git外の音源・DAW project・recipe・iPhone版・handoffをread-onlyで照合し、
  private側へtrack id / source / 方式 / 所在 / 採用判定待ちを記録する。
  private music-opsの既存未コミット作業と競合させない。現行YouTubeの公開担当確認と
  公開URL照合は別工程。音源の移動・削除・upload、未確認の公開済み判定はしない。
  共通手順は`docs/WORK-PROVENANCE-GUIDE.md`。既存verdictを複製せず、出自・親素材・
  不足・Sonarで触れる範囲・改善先をprivate補助記録へ追加。再実行未確認をverifiedへ昇格しない。
  ローカルとcloudの表示を区別し、登録済み素材の所在・サイズのみ点検。MIDI / projectの
  現物と音声素材を区別した再開入口は実装済み。自動DAW起動・音声読込・再生成はしない。
  public機能台帳のtitle / href / statusをprivate表示へread-only結合。未実装・元source回収待ちを
  実作業可能へ昇格させない。private内の一括gateで保存表示と納品側のノートのズレを検出する。
  BL-047の編集素材と比較候補を既存ノートの再開カードへ統合。実入力の親と、同じ生成器系列の
  旧納品への参照を区別し、観測日・byte size・循環・unknown IDを検証。既存catalog/verdictは不変。
  同じprivate表示fileだけを更新・readbackし、ノート同期と音源uploadを混同しない。
  2026-09-19: private側に着手順の設計を追加。既存IDと不足記録を参照し、BL-049へ渡す候補を
  示す。新しい採用判定・素材現存確認・cloud更新を行ったという意味ではない。
  2026-09-20: スマホ用native Google Docs表示を同じprivate folderに追加し、本文・試聴リンク・
  parent・非共有状態をreadback。公開Listenには汎用検索と再開手順だけを置く。
  既存音声のDrive所在確認と、未uploadのローカル試作を区別。音声内容・実mobile試聴は未判定。
  同日追記: 最新方針に合わせ、Listenと同じnativeノートに作品／道具／実験／映像の地図を整理。
  関連repoの既存公開試聴を接続し、同じ生成器系列と実入力の親子、過去版と現在素材を区別する。
  次は既存の一作品について区間・残す音・修正一点を絞り、既存素材と道具で再訪する。
  全ローカル出力、旧原本、YouTube公開履歴の照合は残る。新しい制作面は既定で開始しない。

### BL-047 — offline IDMをDAWで磨くためのopt-in stem出口
- priority : P1
- repo     : namima
- scope    : non-engine-code
- agent    : codex
- human-gate: yes（namimaのmerge・Sonar実操作・音の採用は人間確認）
- status   : wip — claude 2026-09-23。PR #40をreview（3観点＋反証）→確証2件と軽微3件を修正（1f10539）→squash merge（31ee478）。残りはhumanのSonar取込とA〜D試聴（Drive試聴packet化済み）
- source   : userの制作再開・全体最適化依頼、BL-046のsource確認
- detail   : 既存offline rendererの既定出音を保持し、パート別WAV・再生成recipe・
  DAW取込手順を新規出力先だけへ書き出す。stemはmaster前であること、共有残響と
  nonlinear masterの差を明記。全part共通gain・時刻整列・上書き拒否を検証する。
  公開PWA・GPU・機材・既存音源・catalog・採用判定は不変。feature branch + PRまで。
  PR: https://github.com/QuietBriony/namima/pull/40 。7part＋premaster/master比較WAV・
  recipe・取込手順を実装。新規34 tests PASS、同条件の既定masterは変更前と一致。
  短いCPU packetのformat / hash / 量子化後sumを確認。MIDI・個別drum分離は未実装。
  続きは既存packetをhash検証して読み、同じ区間・平均レベルで段階的なmix差を比較する。
  fader値と親packetを残し、元音源・master処理・採用判定を上書きしない。
  比較toolの27 tests（元exporterと合わせ61 tests）PASS。4版のフルWAVと同区間reel、
  任意のM4A・fader表・plan / hashを出力。全版でpatternは不変、聴感の採用は判定しない。
  2026-10-25: 本人は比較と長尺版を試聴済み、最終採用は未確定。音源素材をEP-133で組み替える
  追加レーンをMusicの既存workflowへ整備。repo外の小キット、source hash、切り出しrecipe、
  候補配置と実機配置の分離、録音takeから親作品へ戻る手順を追加。Sonar実取込・今回のkitの
  本体転送・実演奏は引き続きhuman gate。旧packetや作品の採用判定は上書きしない。

### BL-048 — Listening Loopの3案試聴とRSI向けの比較材料
- priority : P1
- repo     : Music
- scope    : non-engine-code / verify
- agent    : codex + human
- human-gate: yes（音楽としての好み・実iPhone・既存runtimeへの採用）
- status   : wip — codex 2026-09-14。独立preview実装、human試聴待ち
- source   : user「単調」「ハエ脳カスタム」「RSI」「既存musicつかっていいよ」
- detail   : `experiments/listening-loop/v1/`で20秒×3案 → 定型評価 → 次の3案。
  既存Tone.js、固定hashのMaleCNS脚運動回路DATAと独自モデルを使う。
  回路なし比較、初期無音、停止・hidden cleanup、有限12round、任意メモ保存。
  data source/licenseと非干渉境界は`docs/LISTENING-LOOP-EXPERIMENT.md`。
  FM・Band Room・Core Rig・Hazama本体は不変、音源や外部コードは取り込まない。
  人の評価を得た後、Openclaw-labで生成/評価方法を比較する材料にできるか検討。
  自動RSI接続、回路の自己改変、音質合格、実iPhone合格、既存runtimeへの昇格は含まない。
  2026-11-16（棚卸し）: `experiments/listening-loop/`は2026-09-15以降commitなし。待っているのは、本人が20秒×3案を聴いて定型評価を1回入れること。

### BL-031 — Music recording review scorecard v2（plan #9・machine↔human 橋）
- priority : P1
- repo     : Music
- scope    : docs
- agent    : claude（枠を作る）+ human（採点を埋める）
- human-gate: yes（採点 1–5 の記入と next_pr_candidate は人間のみ。agent は埋めない）
- status   : wip — advisor 2026-07-12。`docs/recording-review-scorecard.md` 作成済み
  （PR #372 / 40a422b で merge 済み）。scorecard の枠のみ。実採点・そこから派生する
  engine tuning は別
- source   : 2026-07-10 #367 plan #9 / status doc の agent-safe 名指し
- detail   : Music は姉妹 repo 用 scorecard（namima/chill/drum-floor）は持つが自分の
  conductor 面には無かった。machine `self_review` 5 軸（density/lowEnd/brightness=risk・
  restraint/referenceFit=score、極性非対称）を `machine_health`（1=良）へ正規化して
  human 1–5 と同極性で突き合わせ、gap から「機械が過敏／機械が見落とし」を判定 →
  次 tuning PR の根拠にする。出力は metadata-only の `review-result`。
  完了条件: user が実際に 1 パス採点して枠が回ることを確認 → close。scorecard 由来の
  `self_review` 重み/閾値 tuning は engine 凍結域の別 human-gated PR（BL-024 harness で検証）。
  2026-11-16（棚卸し）: 待っているのは、本人が`docs/recording-review-scorecard.md`で1回採点すること（1–5の記入はagentが埋めないと本itemが規定）。

## P2

### BL-054 — Lyric Lab notebook（詩の棚・メモ・改訂）の実iPhone確認
- priority : P2
- repo     : Music
- scope    : non-engine-code / verify
- agent    : human（iPhoneで1回書く）+ codex | claude（問題報告時の修正）
- human-gate: yes（実iPhoneでの書き込み・読み直しは本人）
- status   : wip — codex 2026-11-04（v444／v445を既存本番へ公開済み。実iPhoneでの1回の書き込み確認待ち。2026-11-16の棚卸しでClaudeが作業実績から登録）
- source   : 2026-11-04 SESSION-LEDGER「Lyric Lab notebook / hazama-fm-v444」「Lyric Lab legacy draft visibility / hazama-fm-v445」
- detail   : 進行中のLyric Lab itemが無かったため新規登録（API境界のBL-032、Listen導線のBL-039はDone）。
  v444で詩の棚を入口にし、読む画面・個人メモ・明示的な改訂保存・原文と履歴の表示・任意の音メモ／リンクを追加。
  v2の端末内notebookへ旧データを生成なしで移行し、書き込みは保留中の記録だけを期待するcloud時刻つきで送る。
  衝突時は端末側を残して別の下書きにする。v445は旧記録で最終稿が空・下書きありの場合に下書き、次に種を表示し、
  古いcloud応答が新しいオフラインの旧版を上書きしないことを回帰試験で固定。認証・DB schemaは不変。
  既存本番のroot `sw.js`が`hazama-fm-v445`を返すことを2026-11-16に確認。390px幅のブラウザ検証のみで、
  実iPhoneは未確認（実機待ち3）。私的な詩・メモの本文はrepoへ入れない。
  完了条件: 本人がiPhoneで1回保存→開き直しで残ることを確認したらDoneへ。問題があれば同じitemで直す。

### BL-045 — 和声マップ＋アシッドの8小節session契約と独立preview
- priority : P2
- repo     : Music
- scope    : non-engine-code
- agent    : codex
- human-gate: yes（音を出すpreviewの採用・実MIDI・実機は人間確認。session契約の静的実装は可能）
- source   : 2026-09-07 userの全体統合依頼、`docs/VISUAL-COMPOSER-PLAN.md`
- detail   : 既存Drum Floor / Band Roomを再発明せず、Drums / Acid / Airの8小節を
  同一時間軸で扱う。まずnote/rest/accent/slide/seedの保存・読込契約と負例を実装。
  次にoff-by-defaultな単一transportのpreview、3トラックMIDI＋音色メモへ進む。
  engine / 既定再生 / REC / OUTPUT不変、機材なしが初回完成条件。音質と実機を静的passで代用しない。
  2026-09-19の推奨設計は`docs/BROWSER-WORKBENCH-DESIGN.md`。先にBL-049で既存素材・
  revision・再開の共通sessionを整え、そのevent編集面として実装する。自由なStrudelコードと
  gridの完全相互変換は前提にせず、有限event固定は子revision。元の周期とsourceを保持する。
  2026-09-20: userは新設より既存の整理・改良・把握を希望。着手保留。まずBL-046を進め、
  既存の道具で不足する操作が具体化し、新規制作面を再開する依頼がある時に再検討する。

### BL-049 — 既存ネタをブラウザで触り直す制作台の最初の一周
- priority : P2
- repo     : Music
- scope    : non-engine-code
- agent    : codex
- human-gate: yes（独立previewの試聴・実iPhone・既存runtimeへの採用は人間確認）
- status   : wip — codex 2026-10-01（公開Strudel試奏・2デッキ・acidBros FILE/BPM橋・PCオフライン・JSON持ち運び・PWA更新・自動LIVE/アンビエント・コード手直し後のフェーダー）
- source   : 2026-09-19 user「推奨設計して、今までの作ったネタを活性化させたい」
- detail   : `docs/BROWSER-WORKBENCH-DESIGN.md`の順序1〜2。設計のみ、runtime未実装。
  private制作ノートにある既存stem一組を候補とし、一般化した素材参照・revision・mix記述を定義。
  ローカルfile選択、同一区間の試聴、gain / mute / solo、排他的な原本比較、undo、保存・再開を
  Music内の独立previewへ実装する。つまみ・宣言的コード・変更JSONは同じsessionを編集する。
  元音声と既存catalogを上書きせず、private素材・pathをpublic repoへ追加しない。
  完成条件は一つの過去ネタを一部分だけ変え、元と比較し、閉じて同じ状態へ戻れること。
  初回は既存Tone.js系の一つのclock。Tidal導入・Strudel依存追加・GPU・cloud同期を前提にしない。
  次はBL-045のevent編集、必要なStrudel adapterとchat bridge。新規生成数を成果にしない。
  2026-09-20: 着手保留。最新のuser方針は既存の整理・改良・把握。設計は保管し、
  次の既定タスクに選ばない。既存の道具での不足が具体化した時にuserの再開依頼から検討する。
  2026-09-28: userがスマホから聴きながらコードを触る本人用Cloudflareページを具体的に再依頼。
  `experiments/workbench/v1/`で単一の4小節Strudel試奏を限定実装。従来の共通session、
  作品棚、undo、保存・再開の完成条件は未達であり、このitemは継続する。
  同日追記: 既存4小節をテストとして残し、aphex1初稿を公開試作一覧へ追加。
  選択によるコード復元と端末内の名前付き下書き保存を実装。端末間同期、既存作品棚への
  正式接続、実音・iPhone試聴、共通sessionは未完了のまま。
  同日追記: 本人がaphex1初稿のドラムを過密・速すぎると聴感評価。
  96 BPM相当・ドラムを間引いた調整版を既存IDへ置き、初稿は別IDで比較可能にする。
  調整版の再試聴と最終採用判断は引き続きhuman-gate。
  2026-09-29: 本人の要望でテクノ2案と自動変奏を同じ試奏台に追加。
  再生中の一覧選択で演奏を切り替え、チャット→Git→Pagesの公開待ちを
  演奏操作から分離。新3案の本人試聴、共通session、チャット直結は未完了。
  同日追記: Acid 303 / 909を標準ドラムバンクと合成ベースで追加。
  ブラウザ内の4つまみは演奏中に音とコード値を変える。採用状態は端末内下書きから
  Git管理の試作とListen索引へ昇格する。Computer Useは接続画面だけを操作し、
  スマホ・PCの共通sessionと本人の聴感評価は引き続き未完了。
  同日追記: Acidをより硬い共鳴・フィルター変化・歪みへ調整し、画面に4本の縦フェーダーを追加。
  操作値はコードに残り、初稿は別IDで比較可能。本人の耳によるハード版の最終調整は未完了。
  同日追記: 公開8試作ごとのLEVELと端末内設定、A/B選択・音量・crossfadeを持つ2デッキ同期ミックスを
  同じStrudel試奏台へ追加。BはAのテンポへ同期し、組み合わせコードは既存下書きへ保存可能。
  自動ラウドネス補正・独立transport・実iPhoneの負荷と聴感評価は未完了。
  同日追記: ownerの4 WAV同梱許可を受け、acidBros v153の固定snapshotを独立モジュールへ追加。
  303×2台と909を明示操作で開き、Strudelとの切替時には前の演奏を停止。
  MIDI許可はSettingsからの明示操作だけ。共通clock・音声routing・パターン/コード変換・
  実iPhoneの操作/出音判定は未完了で、音を重ねる前に本人の試聴を要する。
  2026-09-30: 同じブラウザのacidBros FILE保存を既存試奏台に一覧化。保存パッチを
  ページ内または全画面で選び直し、Strudelの`setcpm`とacidBros BPMを明示操作で
  一回ずつ双方向転送する。時計・再生位置・音・パターンの同期は行わず、切替停止を維持。
  実iPhoneのFILE/パッチ再開と出音は本人確認待ち。共通sessionと原本比較/undoは未完了。
  同日追記: 既存試奏台をPCのローカルHTTPでも起動可能にした。初回だけ公開3ループと
  標準909の公開8試作で使う4音をrepo外のuser cacheへ取得し、以後のStrudel/acidBros再生は
  外部通信なしでブラウザ検証。任意の外部サンプル、スマホLAN接続、オンラインとローカルの
  下書き同期は範囲外。2エンジンの時計・保存形式は分かれたまま。
  同日追記: 既存の保存済みコード・LEVEL・2デッキ設定・acidBros FILEを一つのJSONで
  書き出し、別端末/別originへpreview後に追加できる。既存版と設定を保ち、重複は増やさず、
  取り込んだコードは手動Playまで実行しない。未保存編集・音源は含まず、自動同期は未実装。
  実iPhoneでのファイル保存/読込と本人の再開・聴感確認はhuman-gateとして継続。
  同日追記: 同じPages URLをホーム画面へ追加するPWAと「音を端末に保存」を実装。
  約10 MBで既存8試作とacidBrosのオフライン起動を支援。全音源成功後のcache切替、
  固定909のhash確認、WAV Range対応、演奏中はwaitingのままの手動更新、下書き保持を検証。
  後からコードで指定する外部音源は自動cacheせず、source区分を画面とREADMEへ明記。
  実iPhoneのホーム画面追加・機内モード試奏・保存維持/FILE再開は本人確認待ち。
  同日追記: 本人の依頼で同じ試奏台にPCで並べるテクノ演奏面を追加。909/808風の16-step、
  303音符/フェーダー、パートMUTE/音量、既存試作の素材A/Bを一つのStrudel clockで演奏。
  3セット・5シーン・64小節AUTO、既存下書き/JSONへの全状態保存と再開を実装。
  808風は合成近似で音声追加なし。手動コード本文変更はセット操作を無効化して保護する。
  本人の聴感、実iPhone、ARCBドラムの素材照合、共通sessionと原本比較/undoは引き続き残る。
  2026-10-01: 元acidBrosのサイコロと旧AUTOをコード比較。新セットV2は4小節反復＋弱拍の小変奏、
  303の低音/返し、アクセント・スライド風、音色起伏、静かな8小節フィルと追加7打楽器を実装。
  変奏の固定/採用/一段戻しをseedとともに保存。これはセット内の一段undoで、ARCB原本との比較ではない。
  旧セットは旧出音を保持し明示upgradeだけ許す。仮想化widget依存のフェーダー接続を修復し停止中も編集可。
  同日追記: 演奏面を3ボタンで区別し、A/Bコード・BPM・音量・クロスをライブセットへ引き継ぐ。
  追加ドラム/303/パッドはMUTEで開始。外側の混合処理まで編集したコードは変換しない。
  元acidBrosとの音/時計/音符変換は未実装のまま。本人の最新方針は全面自作よりOSS活用、
  復元できる保管と更新比較、良い音源への部分的な差し替え。復元一式の保管整備は未完了。
  同日追記: LIVEの自動展開値を小バーで示し、手動基準は保持。BPMフェーダーはclockへ直結して
  metadata／setcpmだけを更新し、V1/V2/V3の音符・保存形式・fader接続を維持する。
  音楽playback指定、既存contextの再開ごとのresume、明示音声再接続と画面復帰を追加。
  自動値の毎frameコード書換・BPM自動加速・追加音源は導入せず、実iPhoneの負荷と
  Bluetooth／CarPlayの物理音量・出力切替は本人確認待ち。

  2026-10-02: 本人依頼の影グルーヴをV4へ統合。既存打点を守る静かなHPF補助層を量0で開始し、
  リズム・gain・HPF・同一clockの小節同期関数まで編集可能なコードへ出す。V1〜V3と手編集を保護。
  先読みqueryと操作cycleの混同による一小節の余分な遅延を修正し、独立再レビューPASS。
  Workbench83件／aggregate39件とChromeのUI15件／稼働clock24件PASS。本人が既存配信への反映を承認。
  音量を揃えたseed731／BPM128／8小節ABはlocalに保持。未聴取・実iPhone未評価で音質改善は未判定。
  音量差の質問は調査だけとし、masterや303 gainを変更しない。Afterimageとrelay候補は別作業のまま。
  2026-11-16（棚卸し）: `experiments/workbench/`は2026-10-28以降commitなし。休止中。本人が試奏台へ戻った時に再開する。
  既存claimは維持。

### BL-004 — Hazama FM 40Hz focus mode の depth A/B
- priority : P2
- repo     : Music
- scope    : runtime
- agent    : claude（実装）+ human（試聴判断）
- human-gate: yes
- status   : wip — A/B 機構を出荷済み（PR #140 / v188, 2026-05-18）。試聴判断待ち
- source   : docs/USER-NOTES-MEMO.md
- detail   : 40Hz focus mode（default OFF / 8% AM）が耳で違和感を出すか A/B。
  強く感じる場合は depth を 8%→5% に落とす。実装は自律ラン可、最終判断は試聴。
  **進捗（v188）**: A/B 機構を実装 — `fm.html?focusDepth=5`（5%）と `fm.html`
  （8%）を聴き比べ可能。focus status に現 depth を併記。`MusicFocusModulation
  .setDepth()` でも切替可。残るは試聴して 8%/5% を決め、default を確定すること。
  2026-11-16（棚卸し）: 2026-05-18以降判定なし。待っているのは、本人が40Hz ONで`fm.html`（8%）と`fm.html?focusDepth=5`（5%）を聴き比べ、既定を選ぶこと。

### BL-006 — cross-repo listening review round
- priority : P2
- repo     : stack
- scope    : verify
- agent    : human
- human-gate: yes
- source   : docs/cross-repo-listening-review-round.md
- detail   : namima / chill / drum-floor を聴き比べ、次の tuning PR を 1 本だけ選ぶ
  人間レビュー。multi-repo 同時 tuning はしない。

### BL-026 — chill / namima musicality 変更の live 試聴判定
- priority : P2
- repo     : stack
- scope    : verify
- agent    : human
- human-gate: yes
- status   : wip — user 指示「全部マージして」で全 PR merge 済み (2026-06-13)。live 試聴待ち
- source   : 2026-06-13 横断磨き session（Music v326/v333 の教訓を sibling へ翻訳）
- detail   : merge 済みの音楽性変更を live (Pages) で聴いて、戻し / knob 調整を判定する。
  - chill#37 (merged) — harmonic spine: 長さ4 notes プールを barIndex%4 ロック
    + depth/bloom echo PingPong。注意点: morning-light のみ slot2/3 が転回形固定
    （PR コメント参照、1 行追修正可）。
  - chill#38 (merged) — 「chillとまる」修正: lifecycle 停止が Transport 駆動 loop に
    復帰役を任せていて永久無音だった → visible/pageshow/focus で自動復帰。
    手動 STOP は尊重。
  - namima#33 (merged) — 潮 v1: 2 集合 + dyad wrap 解消 + tail PingPong。
  - namima#34 (merged) — 潮 v2 (「あまり変化ない」への増幅): home/deep/bright
    3 区間 192s 周期 + 音場が潮に従う (filter/reverb/tail 係数) + 変わり目の
    告知和音。ノブ: TIDE_PERIOD_MS / 区間境界 / 係数 / 告知 vel。
  - 判定観点: chill が裏→表で鳴り続けるか / namima で 3-4 分内に潮の変化に
    気づけるか / 告知和音がうるさくないか。
  - 2026-11-16（棚卸し）: 待っているのは、上の4 PR（2026-06-13 merge）を公開版で聴いて、戻す／knob調整／そのままを決めること。

### BL-023 — ARM 版 `chouta-surface` の UR44 ドライバ安定化を調査
- priority : P2
- repo     : (stack / 非コード)
- scope    : verify (ハードウェア / ドライバ調査)
- agent    : claude (調査) + human (実機テスト)
- human-gate: yes
- status   : wip — Web research 完了 (`docs/arm-ur44-driver-investigation.md`、
  2026-05-25 chouta-surface)。実機テスト step 1-2 待ち、step 3 は Microsoft 新
  in-box USB Audio Class 2 driver の 2026 中後半 Canary 配布待ち
- source   : studio-surface セットアップ session (2026-05-25)
- detail   : chouta-surface (ARM 版 Surface) では UR44 のドライバ / コネクタ
  挙動が不安定 → 音作り iteration は intel 版 `studio-surface` に集約する
  運用に。将来的に Claude で ARM 版 Windows + UR44 の driver 構成 (Steinberg
  公式 ARM ドライバの有無、汎用 USB Audio Class 2 fallback、ASIO4ALL / Generic
  USB Audio Class driver の挙動差、Windows on ARM の USB スタック制約等) を
  調査し、chouta-surface でも UR44 接続が再現できるか確認。
  実機テストは chouta-surface で行う必要があるため human-gate。
  ※ 急がない (intel 版で運用が回るため)。chouta-surface での試聴ニーズが
  発生したタイミングで着手。
  **進捗 (2026-05-25)**: `docs/arm-ur44-driver-investigation.md` に 2026-05 時点
  のドライバエコシステム整理 (Yamaha Steinberg USB V2.1.9 / Microsoft 新 in-box
  USB Audio Class 2 driver / ASIO4ALL) + 推奨試行順序 (step 1-4) + human-gate
  test checklist を完備。要点: UR44 公式 ARM64 native 見込み薄 (IXO series 限定)、
  Microsoft 新 driver (2026 中後半 Canary preview) が plug-and-play で動く path。
  chouta-surface を直接 Canary 化するのはメイン開発機リスクのため非推奨。

### BL-024 — Hazama FM measurement harness Phase 2 + measured tuning
- priority : P2
- repo     : Music
- scope    : non-engine-code (Phase 2) / runtime (tuning, 別 PR)
- agent    : claude (Phase 2 + tuning 実装) + human (audio capture + 試聴判断)
- human-gate: yes
- status   : wip — Phase 1 + 1.5 + 2 **end-to-end verified** (2026-05-29、preview MCP で
  fm.html lofi を無人 capture → 解析、engine が design 通り再生と確認)。残るは (b) measured
  tuning（taste 方向 user 指定 + 試聴 human-gate）と、任意で他 pill の capture 横展開
- source   : 2026-05-29 measurement harness session
- detail   : harness Phase 1/1.5 (静的 design 解析、6/7 pill, `scripts/hazama-fm-measure.mjs`)
  + Phase 2 analyzer (`scripts/hazama-fm-compare-capture.py`、librosa で録音を design-spec
  と diff) は出荷済。残り 2 段:
  **(a) Phase 2 — live capture compare**: ✅ **end-to-end verified (2026-05-29)**。
  analyzer (`scripts/hazama-fm-compare-capture.py`) + autonomous capture
  (preview MCP で fm.html 再生 → in-page webm→WAV decode → POST receiver
  `scripts/hazama-fm-capture-receiver.py` で disk、ffmpeg 不要) が無人で成立。
  初回 lofi: bpm 83 vs design 82.4、tempo_stability 1.8% (governor 稼働)、
  snare-behind-kick pocket 保持 → engine は design 通り再生、silent override 無し
  (v260-class 不在)。手順は `docs/HAZAMA-FM-MEASUREMENT.md` §Phase 2。BL-022
  polyphony も「同時起動音」録音で RMS spike / dynamic range を測定できる
  (voice-count は in-page telemetry tap 追加が必要)。他 pill (funk/jazz/techno)
  の capture 横展開は任意。
  **方法論的境界 (2026-06-01 検証)**: GENRE pill は generative brain への bias で
  `EngineParams.mode` を hard-set しない (funk capture 試行で pill=funk pressed でも
  mode=lofi のまま near-silent)。→ Phase 2 capture は engine の live blend を測るので
  あって純 pill isolation ではない。lofi capture が成功したのは engine が既に lofi を
  render していたため。録音前に mode===pill + frameId set + audible RMS の engagement
  check が必須 (`docs/HAZAMA-FM-MEASUREMENT.md` §Capture caveat)。Phase 1 が per-pill
  isolated truth、Phase 2 は live-blend reality check という役割分担。
  **(b) measured tuning**: codex が lofi/funk/techno を tune 済 → harness 再測定で
  全 drum pill **drift 0** (target 内) を確認 (2026-06-01)。残る tuning は taste 判断。
  閉じる場合は drum-frames-*.json / genre-flavor.js の PR + 試聴 human-gate
  (studio-surface or user)。focus-listening として現設計が正解の可能性もあるので、
  さらなる tuning 方向は user 指定待ち。
  **訂正 (2026-06-01 fable review)**: 上記「drift 0」のうち bpm/swing 軸は
  metadata field (frame.bpm=表示のみ / frame.swing=dead) を測っていた。consumed
  authorities (fm.js GENRE_PROFILES bpm + engine FM_MODE_SWING + event microMs)
  ベースに harness を再構築した結果、lofi/jazz の **実効 swing (off-8th hat drag)
  が reference 換算の ~1/5** という新 finding。詳細 BL-025 と
  `docs/HAZAMA-FM-MEASUREMENT.md` §Field consumption map。
  完了条件: Phase 2 capture script が `docs/hazama-fm-design-spec.json` と実出力を
  diff 出力 + stack-check 0 BAD。tuning は方向確定 → PR → 試聴確認ごとに 1 件ずつ。

### BL-027 — drum-floor groove の taste チューニング (監査由来・evolution パイプライン)
- priority : P2
- repo     : drum-floor
- scope    : runtime (pocket_director / scoring 重み) — evolution パイプライン経由
- agent    : human (listening-score) → claude/codex (suggest-evolution)
- human-gate: yes
- source   : 2026-06-13 drum-floor 多エージェント監査 (38 agents)。構造 fix は #54 で出荷済、
  残りは taste なので正攻法 (listening-score → suggest-evolution → promotion) に乗せる
- detail   : 監査が出した taste 候補 (いずれも pocket_director / scoring の重み調整で、
  「良くなった」は人間の耳でしか判定できない):
  - fillSlots の位置ボーナス (+0.4 末尾 / +0.22 lateTurn / +0.12 midTurn) が rng(0-1) に
    埋もれ、フィルがフレーズ末に寄り切らない。#54 で phrase-stable にはしたが、末尾寄せ
    にするには位置重みを上げる or rng 振幅を下げる (taste)。
  - hat velocity がゼロ平均ノイズ (rng-0.5)*0.1 のみ → 16th 固定アクセント輪郭にすると
    グルーヴが出る (groove-engine.js hat 層)。
  - breakbeat step-6 の "break ghost response" が part:snare で常時発火 → 真のゴースト
    (ghostScore ゲート + ゴースト voice) に re-voice。
  - nerdy_jazzy_hiphop の soft-displacement kick が microMs +5 固定 → director の
    kick_push_ms に追従させる。
  完了条件: user が listening-score を付け → `suggest-evolution` で pocket_director
  delta を生成 → PR → 試聴 → promotion。multi-repo 同時 tuning はしない (BL-006 方針)。

### BL-029 — ACE-Step で Tabasco 歌入りデモ → Band Room アレンジの指針
- priority : P2
- repo     : Music（制作・参照レーン。runtime には組み込まない）
- scope    : verify / 制作（オフライン）
- agent    : human（CUDA GPU / Apple Silicon / cloud GPU で生成 → 耳で判断 → アイデアを翻訳）
- human-gate: yes
- source   : 2026-06-13 user「ace step 1.5 使える？」→ `docs/ACE-STEP-WORKFLOW.md` でレーン定義
- detail   : ACE-Step 1.5（OSS・LoRA・cover/repaint）で `tabasco-lyrics-final.md` の歌入りフルデモを
  生成し、展開/メロのアイデアを Band Room の Tone.js に**翻訳**（blind copy 禁止）。掟: 出力 wav は
  repo に入れない・実行時依存にしない。副産物として測定ループのジャンル参照ターゲットにも使える（BL-024 連携）。
  **⚠ chouta-surface（ARM64/Snapdragon・CUDA なし）ではローカル生成不可**（`docs/ACE-STEP-WORKFLOW.md §4.5`）。
  ACE-Step を使うなら cloud/レンタル GPU か別マシン。chouta-surface だけで歌入りデモを作るなら
  **Suno（ブラウザ）の方が現実的**（→ `docs/SUNO-WORKFLOW.md`、BL-029 は ACE-Step ルート専用）。
  **実行プロンプト**: GPU 機 workerPC（Codex 専用）に貼る → `docs/CODEX-HANDOFF.md` TASK E。
  **進捗（2026-07 前半）**: workerPC で Tabasco 7 曲の歌入りデモ（MP3）+ beat-synced
  ビジュアライザ（MP4）を生成し、使い捨て公開 repo に配置済み —
  **live: https://quietbriony.github.io/tabasco-acestep-demos/** （repo:
  QuietBriony/tabasco-acestep-demos。参照専用・製品 repo には持ち込まない）。
  残るは user の試聴 → 良い要素の Tone.js 翻訳（human-gate）。
  完了条件: user が（GPU 環境を用意して）1 曲デモ → Band Room で組み立て確認、or Suno ルートに倒す判断。

## Icebox

### BL-008 — engine.js の部分モジュール化
- priority : icebox
- repo     : Music
- scope    : engine
- agent    : codex
- human-gate: yes
- source   : code health 棚卸し（engine.js 約14.8k行のモノリス）
- detail   : `AGENTS.md` hard rule で engine.js は原則凍結。実施するなら明確な境界で
  PR を立て、user 別承認必須。**進捗（2026-05-17）**: satellite-script パターン
  （IIFE + `window.<Name>` 公開、ビルドステップ無し構成向け）を確立。抽出済み:
  cross-repo routing 推薦 → `audio/music-stack-routing.js`（約280行）、
  40Hz focus modulation → `audio/music-focus-modulation.js`（v182・約175行）、
  local recorder → `audio/music-recorder.js`（v183・約180行）、
  packet builders → `audio/music-packet.js`（v184・約700行・metadata-only）、
  Hazama runtime feedback → `audio/music-hazama-feedback.js`（v185・約180行・telemetry）。
  いずれも挙動保存・stack-check 0 BAD で squash-merge 済み
  （PR #131 / #134 / #135 / #136 / #137）。engine.js は 14.8k → 13.5k 行に縮小。
  **現況**: 疎結合な satellite cluster は概ね抽出完了。残る大物候補 mic-follow は
  `MicFollowState` が engine.js 全体で 151 箇所参照・audio loop に毎 tick 織り込み、
  sampler layers は audio trigger 経路と密結合のため、satellite パターンでは
  切り出せない（抽出するなら別アプローチ＋実機試聴 human-gate が必要）。
  engine.js は依然モノリスだが、低リスクな自律抽出余地はここで一区切り。
  **教訓**: v183 で `setRecorderStatus`（共有 status writer）を recorder IIFE に
  閉じ込めてしまい mic/packet が ReferenceError（v184 検証で発覚・同 PR で修正）。
  抽出時は「cluster 外から呼ばれる helper はないか」を grep で必ず確認すること。

---

## Done

### BL-055 — 各アプリの試聴から同じ場所へ戻る、Namimaの景色と応答 ✅ 2026-12-20
- repo: stack / scope: cross-repo / agent: codex / status: done
- source: 本人の景色の違い、音と余韻、全体でのフィードバック統合の希望。
- detail: 既存Listenと試聴メモで、演奏先・残す点・調整・再生不具合を区別。調整と不具合を一件ずつ確認し、必要な感想を手動で渡せる。Namimaは5景色で応答の音程と間を変えた。FMの音声経路と和音の発音判定を修正。実機の聴感は別途、[一巡の手順](../cross-repo-listening-review-round.md)へ。

### BL-052 — 旧試作の正式archiveと既存入口の用途別統合 ✅ 2026-10-01
- repo: stack / scope: docs / GitHub archive settings
- source: 本人「半端な分は統合して整理やアーカイブしてっていいよ」
- detail: BL-019回収完了の`test`／`namima-lab`をmainのclosure commit・open PRなし・回収先と照合し正式archive。
  GitHub APIで両方`archived: true`を確認。コードと履歴を保持。
  既存Listenの台帳を演奏／静かな音／作品棚・段取り／PC制作／試作・設計へ分け、
  活動中のStrudel、ARCB、FM、chill、drum-floor、namimaの役割を残す。
  `docs/archive-repo-harvest-audit.md`に固定SHA・残すエッセンス・移植先を記録。

### BL-030 — #367 planとdoc権威の統合 ✅ 2026-09-07
- outcome : userの全体統合依頼に基づき、既存Listenを総合入口、system manualを利用者向け正本、
  Integration Indexをprotocol/schemaの入口、BACKLOGを作業の正本に固定。
  二つの旧directionとroadmapは明示的な背景・履歴にし、元の提案を削除せず保存。
  道具一覧は14項目のJSONから2表示へ生成し、実装・候補・手動・未実装を区別。
  音質・実mobile・実機のhuman gateは既存itemとBL-045/BL-046へ残す。

### BL-044 — autonomy queue semantic gate ✅ 2026-08-02
- `scripts/check-autonomy-queue.mjs` を追加し、fence / HTML comment / blockquote / codeを除く
  live Markdownからactive / legacy Doneを分離。BL ID一意性、必須field / canonical順・値、
  human-gate / status / protected engine claim、Done heading / outcomeをfail-closedにした。
- 最新ledgerの必須field・stack結果・`backlog` / `next`参照と、全entryの日付順を検証。
  5正例 + 113 memory-only負fixtureで、GPU / audio / model / networkを実行せず固定した。

### BL-043 — Music host DOM seam manifest / gate ✅ 2026-08-02
- `engine.js` 64 ID、`fm.js` 56 ID、audio consumer 2種のDOM lookupをread-only抽出し、
  Core required 60 / optional 5、FM required 76 / optional 31のhost別manifestへ固定した。
- HTML tree / browser-state guardでID exact-case・tag / range / select / ARIA / hidden shim、
  canonical classic-defer consumer、raw-text / plaintext / frameset / foreign / table / select、
  CSP / SRI / legacy language / URL control文字によるconsumer停止をnetworkなしで検証する。
- source token gateはper-ID multisetだけでなくlive function・parameter・owner binding・loop /
  delegated click・genre profile 9-fader domainまで結線。shadow / dead compensation、escaped
  identifier、computed global、string timer、eval / Function / constructor経路をfail-closedにした。
- 101件のin-memory負fixtureをlabel hash / exact count付きで自己検証。stack-check 30 PASS /
  0 FAIL / 0 SKIP（0 BAD）。`engine.js`、HTML / SW / runtime、audio / GPU / modelは不変。

### BL-042 — Band Room auxiliary authority drift gate ✅ 2026-08-02
- test-only hookをメモリ内で注入し、実`loadBandsRegistry()`をfake 503へ通してhardcoded
  Tabasco fallbackを取得。`bands.json`正本と3 path、7曲のID・順序・track・titleを完全一致
  検証し、実timed loader / song lookupもfake JSONで実行した。tracked runtimeは無変更。
- timed lyricsをHey / I got a feeling / Under the Moon / Human Fly / Sisterのexact 5曲へ限定。
  各行をfinite number・非負・strict昇順・registry `duration_s`以内・空でない本文へ固定し、
  TABASCO / Electric Sheepがfinal-sheet fallbackになることも検証した。
- band key / song identity / order / track / title / 3 path、missing / extra ID、string / NaN /
  Infinity / 負値 / 逆順 / 同時刻 / 曲尺超過 / 空本文を個別に壊すin-memory負試験がreject。
- stack-check 29 PASS / 0 FAIL / 0 SKIP（0 BAD）。`band-room.js`、registry、timed JSON、
  audio / GPU / model / network、`br-230` / `hazama-fm-v395`は不変。

### BL-037 — Music satellite / engine seam executable contract harness ✅ 2026-08-02
- 5 satelliteをengine globalsなしの同一VMへ先行loadし、test-only fixtureで47個の遅延
  bindingを後から注入。routing / focus / recorder / packet / Hazama feedbackの5 API群を
  fakeだけで実呼出しし、missing seam、browser fallback、timer / channel cleanupも検証した。
- `index.html` / `fm.html`のhost別Tone契約、classic defer順、重複・欠落・async / module化、
  SW precache一意収録 / marker parityを固定。comment / script body内の偽tag・URL、
  dependency / consumer member driftを意図的に作る負テストがrejectすることも確認した。
- `engine.js`はprovider / consumer markerをtextで読むだけで実行・変更せず、HTML / SW /
  satellite runtimeも不変。Tone / MediaRecorder / DOM / storage / BroadcastChannel / timerは
  同期fakeで、network、実audio、GPU / modelを使わない。`fm-118` / `hazama-fm-v395`据置。
- stack-check 29 PASS / 0 FAIL / 0 SKIP（0 BAD）。実browser挙動、音質、試聴は証明対象外。

### BL-036 — Tabasco songs catalog v2 + drift validator ✅ 2026-08-02
- `presets/tabasco-songs.json`をmetadata-only / runtime非消費の派生inventory v2へ置換。
  7曲のID・順序・title・durationを`bands.json`、BPM / key / 構成を各drum-frame、
  歌詞をfinal文書へ同期し、個人PC絶対path、`TBD` / `todo`、完了済みnext stepを除去した。
- BPM / keyは全曲`human_unverified`を維持し、asset provenanceはBL-035のowner判断に残した。
  Human Fly frameの表示名driftだけをruntime registryへ正規化した。
- runtimeが読まない一覧をSW precacheから外し、旧v1 cache退役のため`hazama-fm-v395`へ更新。
  `check-tabasco-songs-catalog.mjs`が7曲coverage、frame / lyrics / path / status / non-precache
  deliveryをnetworkなしで検証。意図的BPM driftの負試験もFAILを確認して復元した。
- stack-check 28 PASS / 0 FAIL / 0 SKIP。`engine.js`、音源、音色・mix・level、model weight、
  GPU処理、audio renderは不変。PWA更新後のoffline実機確認はbrowser checklistに残す。

### BL-034 — autonomy control-plane の factual catch-up + currency gate ✅ 2026-08-02
- `CODEX-HANDOFF.md`を現行のBACKLOG / LEDGER入口、resource / machine boundary、
  Listen → HAZAMA → Lyric Labへ同期。v276候補、BL-028未着手、TASK E再生成promptを
  実装状況付きhistorical archiveへ封じた。
- `HAZAMA-FM-ARCHITECTURE.md`を5 active repo role、5 public surface、3 manifest、
  same-origin preset、現行audio constants / UI safety / PWA routing / HAZAMA synth laneへ更新。
- `config/autonomy-doc-currency.json`で3文書と事実sourceを
  `last_verified_commit: 04bceffbe7560a04386f32048d221dfa8b51346c`へ固定。
  `check-autonomy-doc-currency.mjs`がancestor、marker、runtime tuple、committed / dirty source
  よりdocが古い状態をnetworkなしで拒否する。
- 監査でv393のTonejs/audio固定URLがSW sample cache分類から漏れる回帰を発見しv394で修正。
  catalog 21 rootを実classifierへ通すgateを追加。stack-check 27 PASS / 0 FAIL / 0 SKIP。
  `engine.js`、sample content、音色・mix・level、model weight、GPU / audio処理は不変。

### BL-033 — 外部依存 / モデル lock + mutable URL / license gate ✅ 2026-08-02
- browser CDN、sample source、worker package、repo-external modelを24件の
  `config/external-dependencies.json` に統合。version / commit・model revision / integrity /
  license / size上限 / 保存先 / 実行machine / fallbackを単一の正本にした。
- catalog 21定義をdependency IDへ接続し、GitHub由来sample URLを同一contentのcommit SHAへ
  固定。mutable URL 0、license statusはverified 18 / pending 5 / N/A 1。根拠がないDirtと
  drum familyは推測せずpending、CasioはCC-BY-NC-SA-4.0へ訂正した。
- ACE-Step / Demucs / Whisperの3モデルはrepo-external・明示download・`worker.gpu`限定。
  download / import / executionは行わず、tracked weight 0をvalidatorでfail-closed検証する。
- `check-external-dependencies.mjs`と`hazama-fm-v393`を追加。stack-check 26 PASS / 0 FAIL /
  0 SKIP。`engine.js`、音色・mix・level、意図するsample content、音源/model weightは不変。
  実CDN取得・実音・GPU実行はhuman gateのまま。

### BL-040 — README / Band Room manual を現行の遊び方へ同期 ✅ 2026-08-02
- READMEに公開Listen / HAZAMA direct / Band Room / Lyric Lab / FM / Core Rigを集約。
  ManualをHAZAMA → START → fail-closed復帰 → Lyric Labの詳細正本にし、Usageは
  用途別レシピと正本参照へ整理した。
- v168-eraのcurrent表現、常にTabasco復元、START連打、Wi-Fi必須等の古い案内を、
  synth-only自動選択、band/song/mode busy、保存visible band/deep-link優先、
  cache-awareの現行挙動へ更新。`check-band-room-docs.mjs`で回帰検証する。
- precache済みdocsを既存PWAへ届けるため`hazama-fm-v392`。Band Room runtime
  (`br-230` / `br-88`)、`engine.js`、音色・mix・level、音源、model / GPU処理は不変。
  stack-check 25 PASS / 0 FAIL / 0 SKIP。実音・mobile・selector昇格はBL-041、
  車載/BluetoothはBL-003のhuman gateに残す。

### BL-039 — Listen hub を HAZAMA / Lyric Lab 現行導線へ更新 ✅ 2026-08-02
- `listen.html` の最初の一手をHAZAMAへ更新し、通常 / `?aiLight=1` の60–90秒quick pass、
  約6分arc、Lyric Lab制作handoffを一画面に統合。v299 Funk / v301 Human Flyは
  historical evidenceとして保持した。
- v388 / v390の現在QAとBL-041の人間試聴境界をlistening backlog、LS-01 / LS-03、
  runtime checklistへ同期。`check-listen-hub.mjs`でroute、local target、静的a11y、
  current / historical境界を回帰検証する。
- `hazama-fm-v391`。Band Room runtime (`br-230` / `br-88`)、`engine.js`、音色・mix・level、
  音源、model / GPU処理は不変。実音・mobile・selector昇格はBL-041に残す。

### BL-038 — Band Room synth-only playability contract + fail-closed START ✅ 2026-08-01
- HAZAMA deep-linkを自動 `AI 再現` にし、非対応の原音modeをdisable。HAZAMAが強制した
  synthだけをTabasco復帰時にstemsへ戻し、利用者がTabascoで選んだsynthは維持する。
- Tone/AudioContext/assetsをfail-closed化し、START中のband/song/mode snapshotとbusy reasonを
  固定。band load rollback、再START失敗時MediaSession、REC無音開始、bridge pending/late resolveを
  CPU-only契約と回帰テストで保護。keyboard shortcut / Help focus / range・mode focusも改善。
- `engine.js` / 音色・mix・level / 音源 / model / GPU処理は不変。stack-check 23 PASS / 0 FAIL / 0 SKIP。

### BL-032 — Lyric Lab API privacy boundary + fail-closed integrity gates ✅ 2026-08-01
- PR #392。Service Worker から `/api/` を完全 bypassし、cache cleanup を
  Music-owned `hazama-fm-*` に限定。Lyric API は fail-closed auth、実body / draft size、
  malformed input、async D1 failure を安全な応答へ統一した。
- `check-cloudflare-pwa-contract.mjs` を追加し、`stack-check` の SKIP fail-closed化と
  `check-js` 自動発見も実施。23 PASS / 0 FAIL / 0 SKIP。engine / 音 / GPU変更なし。

### BL-025 — drum-frames の bpm/swing フィールド: metadata 宣言で決着 ✅ 2026-06-13
- 方針: option (b) を採用。`frame.bpm` (表示のみ) / `frame.swing` (dead field) を
  wire せず、`presets/SCHEMA.md` §2 に「annotation metadata only / playback は
  fm.js GENRE_PROFILES + engine FM_MODE_SWING + event microMs が駆動」と公式宣言。
  wire (option a) は fm.js と二重 tempo 権威になり fm-67 の三重 stacking 再来リスク
  のため非採用。harness は既に consumed-authorities ベース (2026-06-01)。docs-only。

### BL-019 — archive repo harvest 素材の翻訳取り込み ✅ 2026-05-25
- repo: namima / Music / drum-floor / scope: cross-repo docs/reference
- namima-lab → namima: organic-pluck recipe を namima docs へ翻訳（namima PR #32）。
- test → Music: style archetype 4 点 (Ambient/Lo-Fi/Goa/HardTechno) を
  Music の reference-gradient 語彙へ翻訳（Music PR #249）。
  `references/style-archetype-from-test.json` と
  `docs/test-style-archetype-translation.md` を追加し、runtime / UI / samples は不変。
- test → drum-floor: 16-step probability vector の lerp 補間を
  deterministic groove grammar reference として翻訳（drum-floor PR #52）。
  `docs/probability-interpolation-from-test.md` を追加し、raw unseeded randomness は
  runtime 採用しない境界を明記。
- 全体方針: blind copy せず、1 PR = 1 idea、docs-only / reference-only / human-gated。
  将来 runtime 化する場合は別 PR と人間 review が必要。
- verification: Music root `node scripts/stack-check.mjs` PASS 15 / FAIL 0 / SKIP 0。

### BL-012 — chill の harvest reference を runtime recipe へ昇格 ✅ 2026-05-18
- repo: chill / scope: runtime
- `midnight-whisper` / `morning-light` を runtime recipe へ昇格（chill PR #35）。
  `CHILL_RECIPES` 入り・`index.html` / `session.html` セレクタ 6 件・
  `SESSION_BASS_ROUTES`（`morning-light` は A-D-G-E 専用ルート、フォールバックの
  和声ズレを解消）・export pipeline（旧 `SUPPLEMENTAL_RECIPES` 撤去）・README 整備。
  挙動保存・chill checks PASS・実機試聴で 6 recipe 選択と bass route を確認。

### BL-017 — 休眠 engine.js サブシステムを reactivate か削除か判定 ✅ 2026-05-17
- repo: Music / scope: engine
- dormant-asset 監査の前提を訂正。`FocusModulationState` は FM `40HZ` button
  (`fm.html` / `fm.js`) と `window.setFmFocusModeEnabled` / `getFmFocusModeState`
  で現役。`AcidLockState` は `btn_acid_lock` と runtime packet/feedback に露出。
  `MicFollowState` は Core の `btn_mic_follow` と FM の mic follow controls から起動し、
  runtime packet / drum velocity scale / groove bias に現役で効く。
- 実際に未参照だった `randomNoteFromScale()` だけを削除。`randomChordForMode` /
  `randomHazeChord` / melodic director path には影響なし。
- `engine.js?v=fm-89` / `sw.js hazama-fm-v181` に cache bump。
- `node scripts/stack-check.mjs`: PASS 15 / FAIL 0 / SKIP 0（0 BAD）。
- 残る taste 判断は BL-004（40Hz focus depth A/B）として維持。

### BL-016 — Band Room kit セレクタのラベル明確化 ✅ 2026-05-17
- repo: Music / scope: non-engine-code
- 前提訂正済みの minor item を消化。Band Room の `KIT_OPTIONS` label を
  `synth:` と `sample:` prefix で揃え、AI synth kit と曲自身/catalog sample kit が
  セレクタ上で区別できるようにした。既定 `auto-self` behavior は変更なし。
- `band-room.js?v=br-87` / `sw.js hazama-fm-v180` に cache bump。
- `check-band-room-logic.mjs` は Band Room script marker を literal ではなく
  HTML/SW 同期で検証し、kit label guard も追加。
- `node scripts/stack-check.mjs`: PASS 15 / FAIL 0 / SKIP 0（0 BAD）。
- Browser: `http://127.0.0.1:4174/band-room.html` で `br-87` と label 表示を確認、
  console error なし。

### BL-007 — stack-check の health 拡張を検討 ✅ 2026-05-17
- repo: stack / scope: non-engine-code
- 通常の `node scripts/stack-check.mjs` はローカル gate のまま維持し、任意フラグ
  `--deploy-health` を追加。指定時のみ active 5 repo の GitHub Pages URL
  （Music / chill / drum-floor / namima / openclaw）が HTTP 200 を返すかを
  `deploy 200` check として表に加える。ネットワーク依存を通常 gate に混ぜないため、
  過剰な重さや不安定化は避けた。
- `node scripts/stack-check.mjs`: PASS 15 / FAIL 0 / SKIP 0（0 BAD）。
- `node scripts/stack-check.mjs --deploy-health`: PASS 20 / FAIL 0 / SKIP 0（0 BAD）。

### BL-015 — check-hazama-melody.mjs の version hardcode を解消 ✅ 2026-05-17
- repo: Music / scope: non-engine-code
- `scripts/check-hazama-melody.mjs` の `fm-N` / `hazama-fm-vN` literal assert を解消。
  `fm.html` / `index.html` / `sw.js` から `engine.js` と `audio/music-stack-routing.js`
  の cache marker を抽出し、`fm-N` 形式・3箇所同期・engine/routing 同期を検証する
  pattern check へ置換。`sw.js VERSION` も `hazama-fm-vN` 形式だけを見るため、
  今後の cache bump で check script 追従編集が不要になった。
- `node scripts/stack-check.mjs`: PASS 15 / FAIL 0 / SKIP 0（0 BAD）。

### BL-001 — sister repo agent-readiness ✅ 2026-05-16
- repo: chill, drum-floor, namima, openclaw / scope: docs
- chill / drum-floor / namima / openclaw に `AGENTS.md` を作成、STACK-INDEX へ統合。
  drum-floor は pytest が collection error（`drum_floor` 未 import）だったため
  `conftest.py` で repo root を sys.path へ追加し修復。stack-check 0 BAD 達成。
- 詳細は `SESSION-LEDGER.md` 2026-05-16 エントリ。

### BL-011 — openclaw check-pwa-static.mjs の version 引数化 ✅ 2026-05-16
- repo: openclaw / scope: non-engine-code
- `check-pwa-static.mjs` の sw.js VERSION ハードコード assert（`v3` 固定）を、
  正規表現での pattern 検出（`${CACHE_PREFIX}-v<N>` 形）＋ 任意の `--expected-version`
  引数へ置換。cache bump 毎の check script lockstep 編集が不要に。
- AUTONOMOUS-RUN.md プレイブックの初実走で消化（詳細は SESSION-LEDGER）。

### BL-002 — sister repo の domain-logic 検証カバレッジ ✅ 2026-05-16
- repo: chill, namima, openclaw / scope: non-engine-code
- 3 並列エージェントで各 repo に domain-logic check を追加: chill `check-chill-logic.mjs`
  （deterministic-preview 契約 / 公開 adapter / piano-recipe schema）、namima
  `check-mood-profiles.mjs`（mood-profiles schema / family-safe 制約 / 翻訳 logic）、
  openclaw `check-session-manifest.mjs`（session-manifest schema / 例 manifest / connector registry）。
- stack-check は 11 → 14 check に拡張、0 BAD。

### BL-009 — drum-floor JS-side domain-logic check ✅ 2026-05-16
- repo: drum-floor / scope: non-engine-code
- `scripts/check-music-sync-safety.mjs` を追加（~55 assertion）。SYNC 安全不変条件
  （auto-start / arm / MIDI を絶対にしない）、translation contract の clamp / 既知 id、
  groove-engine の決定性（同 seed → byte-identical bar）、`sanitizeControls` の boolean 強制を検証。

### BL-010 — namima sw.js cache version 二重管理を解消 ✅ 2026-05-16
- repo: namima / scope: non-engine-code
- `check-pwa-static.mjs` に sw.js の `VERSION`（`namima-pwa-vN`）と asset cache-buster
  （`?v=stack-M`）の数値一致 assert を追加。drift を gate で検出（sw.js は無改変）。

### BL-005 — integration 境界 docs の整合 ✅ 2026-05-16
- repo: Music / scope: docs
- `integration-catalog.md` と `music-stack-integration-index.md` §3 を STACK-INDEX と整合。
  active repo の `openclaw` が両 catalog から欠落していたのを追加、`hazama` を music-stack
  repo ではなく external reference-only と明示、`namima-lab` / `test` を archived 明記。

### BL-013 — drum-floor の出音改善（生音バリエーション + キック） ✅ 2026-05-16
- repo: drum-floor / scope: runtime（要・試聴確認）
- `src/audio-engine.js`: hit ごとの jitter PRNG（pitch ±2-3 cent / decay ±5-9% / level ±5%）
  と velocity → 音色マッピングを追加し「生音差がない」を解消。kick（tight_band）は
  peak level 0.86x・sub tail 短縮（decay 1.35→1.05x, 0.7x）・transient 後の sweeping
  lowpass で「ポンポン / うるさい」を抑制。cache drum-floor-pwa-v3。
- 出音の良否は試聴で人間が判定。ユーザー指摘ベースの改善。

### BL-014 — Hazama FM の出音改善（funk voice timbres） ✅ 2026-05-16 (v176)
- repo: Music / scope: runtime（要・試聴確認）
- `audio/genre-flavor.js`: funk EP (Rhodes) の和音を flat block → per-note ロール
  （8-22ms）+ voice ごと velocity ばらつきへ。funk clavi フィルタを velocity 追従に
  （静的 cutoff で全ノート同一音色だったのを解消）。`buildFunkDefault` /
  `buildFunkFromFrames` の両経路。engine.js 凍結のため genre-flavor.js で実装。
  cache hazama-fm-v176 / `?v=fm-71`。出音の良否は試聴で人間が判定。

### BL-021 — github-inventory→workspace 直下 移行後のパス文字列クリーンアップ ✅ 2026-05-17
- repo: Music, openclaw, namima / scope: docs
- music-stack を `C:\workspace\github-inventory\music-stack` → `C:\workspace\music-stack` へ
  移動後、旧パス文字列を 18 ファイル（Music docs 9 + `scripts/_*.py` 6 + openclaw docs 2 +
  namima docs 1）で `github-inventory/music-stack`→`music-stack` に置換。
  `cross-repo-listening-review-round.md` の単独 `github-inventory` 参照も文脈修正。機能影響なし。
- 詳細は `SESSION-LEDGER.md` 2026-05-17 エントリ。

### BL-018 — 未配線の preset / reference JSON を wire か削除で整理 ✅ 2026-05-17
- repo: Music / scope: non-engine-code
- dormant-asset 監査の前提を一部訂正。`presets/{ambient,dub,jazz,lofi,techno,trance}.json`
  は engine.js PresetManager（Music Core Rig の preset selector）が直接消費する active な
  「engine 用 6 ファイル」で dormant ではない（AGENTS.md Hard Rule 5・SCHEMA.md §4 が
  Hazama FM の loader.js 6 ファイルと別物と明記）。`references/apple-music-refs.json` は
  sw.js precache 登録済み＋設計リファレンスのため keep。実際に未参照だったのは
  `presets/tabasco-analysis.json` / `unripe-analysis.json` の 2 つのみ — 削除した。
- 詳細は `SESSION-LEDGER.md` 2026-05-17 エントリ。

### BL-020 — 雑多な dormant の cleanup ✅ 2026-05-17
- repo: Music, drum-floor, namima / scope: non-engine-code
- dormant-asset 監査の前提を訂正（2026-05-17 検証）。namima `sketch.js` の v3/v4 "lab"
  variant は存在しない（全コード active）。drum-floor `patches/` は README が将来の
  VCV `.vcv` patch 置き場と明記する意図的プレースホルダで junk ではない。残る
  `engine.js` の `randomNoteFromScale()`（未呼び出し）は engine.js 凍結域のため BL-017 へ統合。
- 詳細は `SESSION-LEDGER.md` 2026-05-17 エントリ。
