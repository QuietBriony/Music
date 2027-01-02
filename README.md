# Music Stack — 聴く・触る・作って残す

**[総合入口：Music Stack Listen](https://music-stack.pages.dev/listen.html)** から、今日の目的に合う道具を一つ選ぶ。
公開先は既存の箱を流用し、公開ページ一覧も同じListenへ戻す。
[GitHub Pages版の別入口](https://quietbriony.github.io/Music/listen.html)も保持する。

- **[全体像と使い方](docs/MUSIC-STACK-SYSTEM-MANUAL.md)** — 最初の15分、全道具、MIDI / Sonar、保存・iPhone・公開への道筋。
- **[道具台帳](config/music-stack-tools.json)** — 実装あり／候補／手動／未実装を区別。Listenとmanualの一覧はこのJSONから生成。
- **[次の楽器：和声マップ＋アシッド](docs/VISUAL-COMPOSER-PLAN.md)** — Drums / Acid / Airの8小節。設計のみ、まだ演奏画面はない。
- **[公開中：LIVE試奏台](https://music-private-live-workbench.pages.dev/?stage=techno)** — LIVEセット、試作のA/Bミックス、コード編集を一つのアプリで試せる。名前付き下書きは端末に保存し、JSONで手動持ち運びできる。「歌詞・録音」では内蔵の「残響の住所」を選び、サビへ移動できる大きな歌詞画面でマイク準備から録音・停止まで操作できる。録ったテイクへすぐ移り、ミックス／声だけ／演奏だけを聴いて、歌詞へ戻れる。歌詞画面の「演奏を再開」から今のフレーズで次のテイクを録れる。元の303／909は「硬さ・うねり・空間」のまとめフェーダー、音色場面A〜H、保存した場面を巡るAUTOでも遊べる。
- **[設計：ブラウザ制作台の全体構想](docs/BROWSER-WORKBENCH-DESIGN.md)** — 共通session、既存作品棚との接続、端末間の自動編集同期は未実装。公開中の試奏台とは範囲が異なる。

active 5 repoの役割は残し、入口・記録・手動受け渡しを統合する。Sonarの代替DAWは作らない。
機材・現配線・PC実状態はprivate `music-ops`が正本。公開ページから実機操作やuploadは行わない。
実装棚卸しと全曲試聴・別PC同期・YouTube公開確認は別で、未確認範囲は総合manualに記載。

独立試聴プレビュー: **[3つ聴いて、ひとつ育てる](https://quietbriony.github.io/Music/experiments/listening-loop/v1/)**。
20秒の3案 → 好み / 単調 / 差が不明 → 次の3案。既存Tone.js合成と実測運動回路の
小さなモデルを使う実験で、FM / Band Room / Hazama本体は不変。
音質・実iPhoneの判定はまだ人の試聴待ち。自動RSI接続なし。
[出典・境界・再現手順](docs/LISTENING-LOOP-EXPERIMENT.md)。

## 設計背景 — UCM Mandala Engine
UCM（Unified Cognitive Model）を音楽生成エンジンへ翻訳し、  
1つの UI / Engine で **静 → 動** を無段階生成する。

## 曲で遊ぶ場合 — HAZAMA → Lyric Lab

1. **[Music Stack Listen](https://music-stack.pages.dev/listen.html)** を開く。
2. current pass の **[HAZAMA Band Room](https://quietbriony.github.io/Music/band-room.html?band=hazama)** へ進む。HAZAMA は `📻 原音`（Still Moving 完成レンダーの stems・v397 収録）が自動選択され、`🎛 AI 再現`（ブラウザ合成バンド）へも切り替えられる。
3. `START` を一度押す。`WARMING UP` / `PREPARING AI` の間は band・song・mode の切替完了を待つ。失敗した場合は START 直下の案内に従って再度 `START`、直らなければ `RESET AUDIO` を使う。
4. 残したい言葉や制作方針が見えたら **[Lyric Lab](https://quietbriony.github.io/Music/lyric-lab.html)** へ渡す。リンクを開くだけでは model の実行・download・音声生成は始まらない。

公開アプリの直接入口:

- [Music Stack Listen](https://music-stack.pages.dev/listen.html) — 現在の試聴順と制作handoff
- [HAZAMA Band Room](https://quietbriony.github.io/Music/band-room.html?band=hazama) — 現行の最短playability入口
- [Band Room](https://quietbriony.github.io/Music/band-room.html) — Tabasco原音 / AI再現、練習・録音
- [Lyric Lab](https://quietbriony.github.io/Music/lyric-lab.html) — 歌詞整理と制作先へのhandoff
- [Hazama FM](https://quietbriony.github.io/Music/fm.html) — 連続フォーカスBGM
- [Music Core Rig](https://quietbriony.github.io/Music/) — 9 fader mixer

### ● 対応ジャンル
- Ambient / Drone
- Lofi / Nujabes
- Modern Jazz
- IDM / Glitch
- Techno / Minimal
- Trance / PsyTrance
- Rave / Club

---

## 🌌 コア思想（UCM-2026β）
### 八観（Core Kernel）
- 体観 / 波観 / 思観 / 財観  
- 創観 / 観察者 / Void / 円観  

フェーダーの重心で音楽の性質が変わる。

---

## 🛠️ システム構成
```
/index.html
/style.css
/engine.js

/audio/
/presets/
/assets/
```

---

## 🎚️ メインUI（フェーダー）
- 静 ⇄ 動（Energy）
- 波観
- 思観
- 創観
- Void
- 円観
- 体観
- 財観
- 観察者

### 使い方マニュアル (ユーザー向け)
- 🎧 **[Band Room クイックガイド](docs/BAND-ROOM-USAGE.md)** — HAZAMAの最短再生、START復帰、用途別の遊び方
- 🎸 **[Band Room 総合マニュアル](docs/BAND-ROOM-MANUAL.md)** — 現行UIの全体像と詳細機能への入口
- 📻 **[Hazama FM 使い方](docs/USAGE-HAZAMA-FM.md)** — 24/7 流しっぱなしフォーカス BGM の操作方法
- 🎚️ **[Music Core Rig 使い方](docs/USAGE-MUSIC-CORE-RIG.md)** — 9 fader mixer の操作方法

### 開発者向け

- 🤝 **[AGENTS.md](AGENTS.md)** — claude code / codex / 他 agent の最初に読む共通契約
- 👯 **[並列開発プレイブック](docs/COLLAB-CLAUDE-AND-CODEX.md)** — claude と codex を並列で動かすガイド
- 🏛️ **[Hazama FM アーキテクチャ](docs/HAZAMA-FM-ARCHITECTURE.md)** — システム全体像
- 🎸 **[Band Room アーキテクチャ](docs/BAND-ROOM-ARCHITECTURE.md)** — 原音/AI 二系統・device ゲート・version 三系統・ゲート一覧・所有境界（1枚地図）
- 🔊 **[Audio-Cost Invariants](docs/AUDIO-COST-INVARIANTS.md)** — 音切れ回帰を防ぐ MUST-NOT-REGRESS 4原則（`scripts/check-audio-cost-gates.mjs` が機械強制）
- 🔒 **[External dependency manifest](config/external-dependencies.json)** — browser CDN / sample / worker package / repo外modelの版、license status、容量、保存先、machine正本
- 🧭 **[Autonomy doc currency](config/autonomy-doc-currency.json)** — handoff / architecture / ledgerの最終事実commitと監視path
- 🎵 **音楽的参照**:
  - [`references/apple-music-refs.json`](references/apple-music-refs.json) — 全 18 アーティスト x production translation
  - [`references/hazama-fm-pill-refs.json`](references/hazama-fm-pill-refs.json) — GENRE pill → reference 紐付け
- 🔬 **整合性監査**: `python -X utf8 scripts/audit.py [--quiet]`
  - 全リソース (preset JSON / loader / sw precache / cache buster / engine 9 番組 / LEVEL_BY_GENRE) を 1 発でチェック
  - `0 BAD, 0 WARN` で exit 0、BAD で exit 1 (CI 向け)
  - `--quiet` でほぼ silent (CI / pre-commit hook 用)
- ✅ **JS syntax**: `node scripts/check-js.mjs`
- ✅ **Band Room pure logic**: `node scripts/check-band-room-logic.mjs`
- ✅ **FM route / handoff DOM**: `node scripts/check-fm-route-badge.mjs`
- ✅ **Hazama FM の再生と停止**: `node scripts/check-fm-playback.mjs`
- ✅ **Music Core Rig のパッドと中断**: `node scripts/check-core-rig.mjs`
- ✅ **SYNCの受け渡し**: `node scripts/check-sync-handoff.mjs`
- ✅ **PWAの版の入れ替え**: `node scripts/check-sw-update.mjs`
- ✅ **Music satellite / engine seam**: `node scripts/check-music-satellite-contract.mjs`
- ✅ **Music host DOM seam**: `node scripts/check-music-host-dom-contract.mjs`
- ✅ **External dependency / model-weight gate**: `node scripts/check-external-dependencies.mjs`
- ✅ **Autonomy document currency gate**: `node scripts/check-autonomy-doc-currency.mjs`
- ✅ **Autonomy queue semantic gate**: `node scripts/check-autonomy-queue.mjs`
- ✅ **Tabasco derived inventory gate**: `node scripts/check-tabasco-songs-catalog.mjs`

### 参考資料
- Reference-Driven Generative Rig: [docs/reference-driven-generative-rig.md](docs/reference-driven-generative-rig.md)
- Apple Music references: [references/apple-music-refs.json](references/apple-music-refs.json)
- Reference analysis template: [docs/reference-analysis-template.md](docs/reference-analysis-template.md)
- Music stack integration index: [docs/music-stack-integration-index.md](docs/music-stack-integration-index.md)
- Okinawa Local Lyric / Scene OS: [docs/lyric-os/okinawa-local/README.md](docs/lyric-os/okinawa-local/README.md)
- Music Stack Orchestra Direction: [docs/music-stack-orchestra-direction.md](docs/music-stack-orchestra-direction.md)
- Music Stack Orchestra Development Direction: [docs/music-stack-orchestra-development-direction.md](docs/music-stack-orchestra-development-direction.md)
- Music Orchestra Protocol: [docs/music-orchestra-protocol.md](docs/music-orchestra-protocol.md)
- Music Stack SYNC manual: [docs/music-stack-sync-manual.md](docs/music-stack-sync-manual.md)
- MIC Jam / Groove Drive: [docs/mic-jam-groove-drive.md](docs/mic-jam-groove-drive.md)
- Mode timbre palettes: [docs/mode-timbre-palettes.md](docs/mode-timbre-palettes.md)
- Music Radio Brain: [docs/music-radio-brain.md](docs/music-radio-brain.md)
- Codex Composer workflow: [docs/codex-composer-workflow.md](docs/codex-composer-workflow.md)
- Music Session Packet Schema: [docs/schema/music-session-packet.schema.json](docs/schema/music-session-packet.schema.json)
- Lyric OS Scene Schema: [docs/schema/lyric-os-scene.schema.json](docs/schema/lyric-os-scene.schema.json)
- Orchestra Routing Map: [docs/music-orchestra-routing-map.md](docs/music-orchestra-routing-map.md)
- Preset translation schema: [docs/preset-translation-schema.md](docs/preset-translation-schema.md)
- Repo Harvest Orchestra Workflow: [docs/repo-harvest-orchestra-workflow.md](docs/repo-harvest-orchestra-workflow.md)
- Worker Gaming runbook: [docs/WORKER-GAMING-RUNBOOK.md](docs/WORKER-GAMING-RUNBOOK.md)
- Chrome Computer Use baseline: [docs/CHROME-COMPUTER-USE-BASELINE.md](docs/CHROME-COMPUTER-USE-BASELINE.md)
- Worker Gaming environment setup log: [docs/WORKER-GAMING-ENV-SETUP-2026-05-31.md](docs/WORKER-GAMING-ENV-SETUP-2026-05-31.md)
- Music PC DAW parity runbook: [docs/MUSIC-PC-DAW-PARITY-RUNBOOK.md](docs/MUSIC-PC-DAW-PARITY-RUNBOOK.md)
- Hardware jam routing: [docs/HARDWARE-JAM-ROUTING.md](docs/HARDWARE-JAM-ROUTING.md)
- Music hardware dashboard: [docs/music-hardware-dashboard.html](docs/music-hardware-dashboard.html)
- EP-133 K.O.II / Band Room workflow: [docs/EP133-KOII-BANDROOM-WORKFLOW.md](docs/EP133-KOII-BANDROOM-WORKFLOW.md)
- Band Room AI recreation growth loop: [docs/BAND-ROOM-AI-RECREATION-GROWTH-LOOP.md](docs/BAND-ROOM-AI-RECREATION-GROWTH-LOOP.md)
- Worker Gaming safe operator run: `python -X utf8 scripts/worker-gaming-pipeline.py operator-run tabasco human-fly --open-dashboard --open-folder`
- Worker Gaming DAW doctor: `python -X utf8 scripts/worker-gaming-pipeline.py check-daw`
- Worker Gaming hardware doctor: `python -X utf8 scripts/worker-gaming-pipeline.py check-hardware`
- Sonar / EP-133 handoff checklist: `python -X utf8 scripts/worker-gaming-pipeline.py sonar-ep133-handoff tabasco human-fly`
- Music PC setup snapshot: `python -X utf8 scripts/worker-gaming-pipeline.py snapshot-setup`
- Archive repo harvest audit: [docs/archive-repo-harvest-audit.md](docs/archive-repo-harvest-audit.md)
- Xtal reference gradient: [docs/xtal-reference-gradient.md](docs/xtal-reference-gradient.md)
- Xtal reference gradient depth map: [docs/xtal-reference-gradient-depth-map.md](docs/xtal-reference-gradient-depth-map.md)
- iOS Safari background playback check: [docs/ios-safari-background-playback-check.md](docs/ios-safari-background-playback-check.md)
- Browser listening checklist: [docs/runtime-browser-listening-checklist.md](docs/runtime-browser-listening-checklist.md)

---

## 🔁 オートモード
- 観のランダム遷移（1–10 min）
- 最大 50分のシームレスサイクル
- 静⇄動の揺らぎモード

## 📻 Hazama FM mode
START 一発で永遠に流れるフォーカス BGM ページ。`MusicRadioBrain` (9 番組: fieldStudy / glassCoding / dryGridWork / ghostPressure / voidRoom / hardTechno / liveJazz / nightFunk / quietPiano) を可視化、`engine.js` は無変更で再利用。
- Local: `fm.html` をローカルサーバー経由で開く (例: `python -m http.server 8000` → `http://localhost:8000/fm.html`)
- 詳しい使い方: [docs/USAGE-HAZAMA-FM.md](docs/USAGE-HAZAMA-FM.md)

## 🎚️ Music Core Rig (full mixer)
9 fader を直接動かして音作り・録音できる mixer モード。Hazama FM と同じ engine。
- 詳しい使い方: [docs/USAGE-MUSIC-CORE-RIG.md](docs/USAGE-MUSIC-CORE-RIG.md)

---

## 🎵 音響アルゴリズム
- Infinite Drone Engine  
- Euclid Rhythm  
- Noise-Warp Synth  
- Jazz Stab Generator  
- IDM Glitch Engine  
- Pattern Mutation System  

---

## 🌈 UI（曼荼羅 OS）
- 青系透明 6レイヤー曼荼羅
- 回転・ブレンド・中心核の呼吸アニメ
- JP/EN 切替

---

## 📘 ライセンス
Free for personal use  
（あなた専用の音響曼荼羅 OS）

