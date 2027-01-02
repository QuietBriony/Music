# AGENTS.md — Music repo operating contract

## 通常の改善は検証後に本番へ（2026-10-28・本人指示）

本人が任せたMusic関連の改善は、公開前の人間レビュー・試聴承認を必須にしない。
PWAは既存の本番へ出してから本人が聴く運用とし、実装 → 必須検証 → 自分の差分確認 →
merge / main push → 既存の本番へdeploy → 公開版とPWAの更新確認 → 本人の感想で調整、まで進める。
通常の全件検査経路では、別担当の独立レビューも公開の必須条件にしない。
同じ最終HEADのstack-check（FAIL 0 / SKIP 0 / 0 BAD）、各repoの必須検査、cache同期、
担当scope・clean状態・変更履歴・公開反映の証拠・ロールバック手段は維持する。
実iPhoneの聴感が未確認でも公開を止めず、未確認と明記して本番での試聴へ渡す。
新しい公開先、未承認の音源追加、認証や権限の変更、外部機器のarm・record・MIDI送信などは
この通常公開ルールへ含めない。各アプリ自身の手動開始・metadata-onlyの境界も維持する。

このリポを触る agent (claude code / codex / 他) が **最初に読む** 共通ルール。
Hazama FM と Music Core Rig を壊さずに磨くための最低契約事項。

詳しい並列開発ガイドは [docs/COLLAB-CLAUDE-AND-CODEX.md](docs/COLLAB-CLAUDE-AND-CODEX.md) を参照。

---

## Workspace map

通常の作業ディレクトリは `C:\workspace\music-stack\Music`。
`C:\workspace\music-stack` は workspace container であり、Music repo そのものではない。

同じ workspace にある sibling repo:

- `C:\workspace\music-stack\chill`
- `C:\workspace\music-stack\drum-floor`
- `C:\workspace\music-stack\namima`
- `C:\workspace\music-stack\openclaw`

sibling repo を触る場合は、その repo の `AGENTS.md` を先に読む。

### Optional private operator overlay

`C:\workspace\music-stack\music-ops` が利用可能な環境では、所有機材、実配線、
実配置、machine の現在状態について回答・変更する前に、次を先に読む。

- `../music-ops/AGENTS.md`
- `../music-ops/docs/INDEX.md`
- `../music-ops/inventory/equipment.json`
- `../music-ops/inventory/sites.json`
- `../music-ops/routing/profiles.json`
- `../music-ops/machines/machines.json`

`music-ops` は private operator overlay であり、active runtime repo ではない。
private repo がない clone / CI / public contributor 環境では、所有・現配線・現配置を
推測しない。Music 内の public-safe な一般情報だけを使い、実機依存の結論は
`needs_verification` とする。private site label、hostname、財務情報、exact physical
constraint を Music へコピーしない。

別 PC で workspace / Codex App 表示を再現する手順は
[`docs/NEW-PC-SETUP.md`](docs/NEW-PC-SETUP.md) を参照。

---

## Communication

- user への報告・進捗共有・最終回答は、特に指定がない限り **日本語を基本**にする。
- コマンド名、ファイルパス、API 名、エラー文、コード識別子は原文のまま書いてよい。
- PR タイトルや commit message は既存履歴に合わせて英語 / 日本語を選ぶ。

### 既存の入口へ戻す（2026-09-20）

現方針は新設より、既存の整理・改良・把握を優先する。新しいdashboard / repo / 制作面を
既定の次工程にしない。公開の入口は`listen.html`、個別作品の履歴はprivate再開ノートへ戻す。
公開ページを追加・変更した作業を閉じる時は、Listenの該当入口と説明を同じ作業で更新する。
道具の事実は`config/music-stack-tools.json`を更新して既存rendererで表示を揃え、
関連repoの公開デモはListenの作品／実験／映像sectionへリンクする。別の一覧を新設しない。
個別作品は既存IDへ「何の版・何を変えた・どこで聴く・何が残る・次の一手」を紐づける。
privateな作品名・file ID・素材pathはpublicへ転記せず、未照合・未採用もそのまま記録する。

### 公開先の箱を流用する（2026-10-01・本人方針）

公開先を増やすと本人が追えなくなるため、既存のCloudflare Pages / GitHub Pages / repoを流用する。
本人が新設を明示依頼した場合を除き、新しいhosting project・Pages repo・別の公開一覧を作らない。
Musicは既存`music-stack`（`https://music-stack.pages.dev/`）、独立試奏台は既存
`music-private-live-workbench`を使い、追加の演奏面は同じ箱のpath・query・画面内切替へ戻す。
MusicのGitHub Pages版とsibling 4 repoの既存Pagesも保持し、普段のブックマークは
`https://music-stack.pages.dev/listen.html`へ一本化する。更新ごとのdeployment hash URLは
版確認用として扱い、普段使う新しい入口として案内しない。
公開ページ一覧は同じ`config/music-stack-tools.json`から既存Listenとmanualへ生成する。
公開ページを変更したら、その用途と入口を同じ作業で更新し、既存公開先への反映も確認する。

---

## Autonomous development engine

music-stack 全体の自走開発は `docs/autonomy/` のエンジンで運用する。
新しい session は **まず [docs/autonomy/STACK-INDEX.md](docs/autonomy/STACK-INDEX.md)** を読む。

- 作業フロー: [docs/autonomy/AUTONOMOUS-RUN.md](docs/autonomy/AUTONOMOUS-RUN.md)
- 作業待ち行列（次にやること）: [docs/autonomy/BACKLOG.md](docs/autonomy/BACKLOG.md)
- セッション記録: [docs/autonomy/SESSION-LEDGER.md](docs/autonomy/SESSION-LEDGER.md)
- 5 repo 一括検証: `node scripts/stack-check.mjs` — 各 repo の既存チェックを集約。
  **`0 BAD` が通常の commit 前提**。下記「Worker JSON handoff 限定経路」の全条件を満たす場合だけ置換できる。

---

## Hard rules (絶対守る)

1. **`engine.js` は原則改変禁止**。12k 行のライブランタイム。
   - Hazama FM 用の追加は `fm.js` / `fm.css` / `audio/genre-flavor.js` で吸収する
   - どうしても engine 内部を触る必要があるときは **必ず `MusicRadioBrainState` 周辺のような明確に境界が引ける箇所** に限定する
   - 例外: cache buster / VERSION の bump、Music Core Rig と Hazama FM が共有する短い runtime cue API のみ
2. **検証済み PR / branch の agent merge は許可**。user が作業を任せた範囲の PR / branch は、`node scripts/stack-check.mjs` で `0 BAD`（または下記限定経路の `NARROW_GATE_PASS` と実在する独立レビュー）、mergeable / clean、かつ今回の作業に属すると確認できれば main へ merge・pushし、merged branch を削除してよい。古い PR・他 agent の未検証作業・判断不能な branch は混ぜず、final で残件として明示する。
3. **音源 / サンプル / 歌詞は原則 repo に追加しない**。例外として owner が2026-09-29に明示許可した独立試奏台の `experiments/workbench/v1/third_party/acidbros/assets/samples/tr909/` の4 WAV（合計438,798 bytes）のみ同梱する。この例外を他の音源やCore Rig / FM / Band Roomへ広げない。出所とhashは`experiments/workbench/v1/third_party/acidbros/UPSTREAM.md`。
   - 2026-10-12の本人の「歌詞もアプリからそのまま選べるように」により、この会話で作ったオリジナル「残響の住所」初稿だけを `experiments/workbench/v1/src/vocal-lyrics.js` へ同梱・公開する。個人の編集歌詞・録音・他作品の歌詞には許可を広げない。
   - 2026-10-18の本人の明示承認により、既存Music／Pagesでの原音直接再生用に `presets/tabasco-premix/` の7 M4A（合計46,658,249 bytes）のみ追加・公開する。分離前の現存する仮ミックスであり、元のマルチトラックではない。出所・対象7曲・SHA-256は同ディレクトリの `provenance.json`。他音源への許可に広げない。
   - 2026-11-17（JST、時刻不明）の本人のこの会話への直接入力により、練習PWAの歌詞に限り、次の曲別例外を追加する。原文：「歌詞の許可：安里屋ゆんた・てぃんさぐぬ花・月ぬ美しゃの、伝承の歌詞（2番以降も含む）はアプリに入れてOK。標準語の「新安里屋ユンタ」の歌詞は入れないで。」。伝承・出典・節への適合を確認した本文だけを使い、近現代曲や現代語訳・録音・画像には広げない。出所と許可は `practice/songs/lyrics-provenance.json`、調査判断は `practice/songs/minyo-v42-research.json`。
     - 安里屋ゆんた：同日・上記原文の伝承歌詞のみ許可。v42では現在の宮良長包の節へ合う裏付けがないため歌詞は追加しない。「新安里屋ユンタ」の標準語歌詞を含めない。
     - てぃんさぐぬ花：同日・上記原文により伝承歌詞の1〜3番を収録。Lrschneider / Music Stackの簡略譜へ加える歌詞位置・読み・独自の意味も CC BY-SA4.0 を維持する。
     - 月ぬ美しゃ：同日・上記原文により伝承歌詞の1〜3番と確認した囃子を収録。新規の位置・読み・独自の意味は CC0。現代の別歌詞・編曲・訳は含めない。
   - 2026-11-17（JST、時刻不明）の本人の直接入力の原文：「main の docs/autonomy/BL-053-minyo-handoff.md を読んで、そのとおりに v42 を進めてください。」。本人が採用した引き継ぎの権利条件6により、既存の英語歌詞2曲も曲別例外として明記する。
     - Amazing Grace：同日・上記採用原文に基づき、既存の John Newton（1779）の英語第1節のみ。PD。新しい節・訳詞は追加しない。
     - きらきら星：同日・上記採用原文に基づき、既存の Jane Taylor（1806）の英語原詞冒頭と練習用反復のみ。PD。日本語訳詞は含めない。
   - 2026-11-17（JST、時刻不明）の本人の直接回答「3曲の伝承歌詞も収録してOK」を、新規3曲の伝承歌詞の例外として追加する。質問は「次候補の「安波節・赤田首里殿内・谷茶前節」に、出典と節を確認できた伝承歌詞（まず1番と伝承の囃子）を収録してよいですか？」。出典と節を確認した伝承の1番・囃子だけに限定し、現代の歌詞・訳・録音・先生の画像や編曲へ広げない。原文・曲別範囲は `practice/songs/lyrics-provenance.json`、判断は `practice/songs/folk-v43-provenance.json`。
     - 安波節：古典の伝承1番を、本調子の簡略譜と一緒に収録。読みはks-sanshinの掲載読みによる。新たなやさしい意味・歌詞位置はCC0。
     - 赤田首里殿内：琉球村掲載形に基づく伝承の1番・囃子と、アプリで付けた読み・意味を収録。新たに付けた部分はCC0。工工四は先生の動画を参照し、この歌詞欄は手動送り。
     - 谷茶前節：伝承の1番と琉球村だけに掲載された形の囃子、アプリで付けた読み・意味を収録。囃子の他資料との照合済みとはしない。新たに付けた部分はCC0。伊計離節との接続は含めず、この歌詞欄は手動送り。
   - 2026-12-29に本人が一般公開を指定したBand Roomの「遊び検討」3曲に限り、`presets/arcb-retakes/` の「いいねのうた（満ち潮）」（ギターブレイク入り）、「Let It Turn Red」「First Ferry」の完成ミックス3点を既存MusicとPagesに収録する。同日、本人指定により後半2曲の本線をBに差し替え、1曲目は13秒過ぎのリフを軽くして後半のギターブレイクを残した版に更新した。対象とSHA-256は同ディレクトリの `provenance.json`。別版や原録音、歌詞、個人用のファイルやリンクは含めない。
   - 2026-12-29に本人が同じ「遊び検討」への追加を指定した「Bass Reply」「Night Steps」「Pocket Dub」の完成ミックス3点だけを同じ場所に収録する。模擬演奏に使った個別音声、ステム、別テイクや端末の設定は収録しない。
   - 2026-12-31に本人が「遊び検討」への一般公開を指定した07「生ベースに返す｜小石」の完成ミックス1点だけを既存のMusicとPagesに追加する。対象とSHA-256は `presets/arcb-retakes/provenance.json` に記録。生ベースの原録音、パート別の音声、別版や制作ファイルは含めない。
4. **GitHub Actions の新規追加は user 承認必須**。現状は `audit.py` をローカル / CI 任意手動実行。
5. **`presets/*.json` (Hazama FM 用 6 ファイル) と `presets/<legacy>.json` (engine 用 6 ファイル) を混同しない**。詳細は `presets/SCHEMA.md` Section 4.
6. **外部 / sister repo からの harvest は非干渉で**:
   - sidecar（docs / schema / JSON）を先に作る
   - 直接コードコピーや `engine.js` への即接続は禁止
   - 試運転は feature flag または adapter で off-by-default
   - 通常のPWA改善は検証済みpreviewをPRで1件ずつ反映し、本番公開後の本人試聴で調整する
   - 既存の default 再生 / OUTPUT / recorder / AutoMix / pads は変えない
7. **端末 identity は fail-closed**。Music repo の local git config に
   `music.machineName` と `music.machineHost` の両方が必要。
   `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\music-machine.ps1 -Json`
   で確認し、
   未設定、hostname mismatch、必要 capability 不足では端末固有処理を進めない。
   identity の変更は対象の物理 PC 上で
   `scripts\music-machine.ps1 -SetMachine <登録名>` を明示実行する。

---

## Integrity gate (commit 前に必ず通す)

```bash
python -X utf8 scripts/audit.py
node scripts/check-js.mjs
node scripts/check-band-room-logic.mjs
node scripts/check-fm-route-badge.mjs
```

Hazama FM・Music Core Rig・SYNC・PWAを触った時は、次も通す。

```bash
node scripts/check-fm-playback.mjs
node scripts/check-core-rig.mjs
node scripts/check-sync-handoff.mjs
node scripts/check-sw-update.mjs
```

通常経路では `0 BAD, 0 WARN` の状態でのみ commit する。BAD があれば commit せず原因解決。下記限定経路に該当しなければ、この条件は変わらない。

これが claude code / codex どちらでも回るので、**両 agent が同じ整合性ゲートを共有**できる。

### Worker JSON handoff 限定経路

既定は従来の5 repo全件検査と上記 Integrity gate。例外は、追跡済みの
`scripts/worker-gaming-pipeline.py` と
`scripts/tests/test_worker_gaming_pipeline.py` だけの変更で、
[docs/WORKER-HANDOFF-GATE.md](docs/WORKER-HANDOFF-GATE.md) の全条件を満たす候補に限る。
ファイル名だけでは許可しない。source の `_read_json` の既定の判定範囲だけを変更し、
他の処理・副作用・固定fixture・既存テスト契約を変えないことを機械検査と独立レビューで確認する。

確認済みの現行main基点に含まれる未変更のgateを使い、最終候補と一致する専用回帰試験、
実在する別担当の独立レビュー、専用checkoutの排他所有を確認した
`NARROW_GATE_PASS` だけが、上記全件／Integrity検査を置換できる。
JSONの自己申告だけでレビュー真正性や排他所有を確認済みにしない。
基点・所有・レビューが不明、対象外ファイル、dirty／未追跡／ignored内容、
検査失敗・未レビュー・候補差分変更があれば従来の full gate を要求する。
full gate を権限・設定・他repo書込などの制約内で実行できなければ停止し、合格扱いしない。
自動で別経路・昇格・設定変更・再試行へ進まない。

AGENTS、gate本体とそのテスト、runner、文書自身の変更はこの例外の対象外であり、
このルール自身を限定経路で承認しない。この条項だけが、他のMusic作業文書にある
一般的な全件検査必須条件に対する限定例外である。他の変更は従来どおり。
mergeable／clean、担当scope、公開承認、必要な実行承認の条件は維持する。
OS実行ポリシー、Git trust、権限、認証、network、安全保護の変更を許可する条項ではない。


`audit.py` が見る範囲:
- preset JSON (Hazama FM 6 ファイル) の schema / version 整合
- `loader.js` PRESET_FILES と FS の整合
- `genre-flavor.js` PRESET_BY_GENRE と loader keys の対応
- `sw.js` precache list (Hazama FM 6 ファイル + 必要 assets) の網羅と local file existence
- cache buster (`?v=fm-N` / `?v=br-N`) が `fm.html` / `index.html` / `band-room.html` と `sw.js` precache list で path 単位一致
- `sw.js VERSION` が expected version / release docs と一致
- engine.js `MUSIC_RADIO_BRAIN_PROGRAMS` の各番組が reset / reason / target / station ident / bias を満たす
- `LEVEL_BY_GENRE` が全 7 pill (any/ambient/techno/lofi/jazz/funk/piano) をカバー

---

## Cache buster discipline

UI 変更 (fm.html / fm.js / fm.css) は **必ず 3 箇所同期 bump**:
1. `fm.html` の `?v=fm-N` (全 script/link)
2. `sw.js` の `PRECACHE_URLS` 内 `?v=fm-N`
3. `sw.js` の `const VERSION = "hazama-fm-vN"`

`audit.py` が一致を検証する。

ローカルから手動で bump する手順 (claude / codex 共通):
```bash
# 例: v32 → v33
sed -i 's/v=fm-32/v=fm-33/g' fm.html sw.js
sed -i 's/hazama-fm-v32/hazama-fm-v33/g' sw.js
python -X utf8 scripts/audit.py   # 0 BAD 確認
node scripts/check-js.mjs
git add -A && git commit -m "..." && git push
```

---

## Branch & PR convention

| 状況 | 推奨 |
|---|---|
| Hazama FM の UI/UX 改修 | feature branch (`feature/<topic>`) → PR → 検証・差分確認 → agent merge・既存本番へdeploy |
| 音量・LEVEL_BY_GENRE 微調整 | main 直 push 可 (claude code の 1 行変更パターン) |
| engine.js 改変 | **必ず PR**、`stack-check` 0 BAD と差分レビュー必須。user が merge まで任せた作業は検証後に agent merge 可 |
| docs only | main 直 push 可 |
| 並列開発で衝突懸念ある時 | feature branch + PR で安全に |

`git pull --ff-only origin main` を **作業前に必ず実行**。
他 agent の最新 commit を取り込んでから新作業。

---

## Cache / preset 取り込み手順 (sister repo から)

```bash
# sister repo の main から JSON を fetch
curl -sL https://raw.githubusercontent.com/QuietBriony/<repo>/main/exports/<file>.json \
     -o presets/<file>.json

# audit で schema チェック
python -X utf8 scripts/audit.py

# 必要なら cache bump (sw.js precache に追加が要る場合)
# commit + push
```

詳細は [`docs/codex-prompts/<repo>-export.md`](docs/codex-prompts/) と
[`presets/SCHEMA.md`](presets/SCHEMA.md) 参照。

---

## Agent-specific notes

### claude code (この repo 内では UI/UX + 統合 orchestrator 役)

- 強み: アーキテクチャ俯瞰、preset 取り込み (sister repo → Music)、UI/UX 改善、ドキュメント整備、整合性監査の orchestrator
- 担当しやすい範囲: `fm.js` / `fm.css` / `fm.html` / `audio/genre-flavor.js` / `presets/loader.js` / `scripts/audit.py` / `docs/`
- `engine.js` には触らない方針

### codex (このリポ内では deep 修正 + sister repo specialist 役)

- 強み: 各 sister repo の事情に詳しい、ローカル test 実行、PR 完結
- 担当しやすい範囲: sister repo の export 増強、Music 内の deep refactor、特定の narrow なバグ修正
- engine.js に手を入れる必要があるときは codex が PR を立てて必須検証・差分確認後に merge（engineの変更境界は維持）

### 並列開発 (両方が同時に動く場合)

- 各 agent は **commit 前に `git pull --ff-only origin main`** で最新化
- 他 agent が同じファイルを触ってたら、**今の作業ブランチに rebase** or **手動マージ**
- 衝突しやすいファイル: `fm.js` (最頻出)、`fm.css`、`sw.js`、`audio/genre-flavor.js`
- 衝突しにくいファイル: `presets/*.json` (各 sister repo 別)、`docs/*.md` (基本独立)、`scripts/audit.py` / `scripts/check-*.mjs` (両方が育てる)

---

## 緊急ロールバック

main で重大バグが出たら:
```bash
git revert <bad-commit-hash>
git push origin main
```
GitHub Pages が次に build した時点で復旧 (1-2 分)。
強制 push (`--force`) は禁止。

---

## 参考

- [docs/COLLAB-CLAUDE-AND-CODEX.md](docs/COLLAB-CLAUDE-AND-CODEX.md) — 並列開発の詳細プレイブック
- [docs/HAZAMA-FM-ARCHITECTURE.md](docs/HAZAMA-FM-ARCHITECTURE.md) — システム全体像
- [presets/SCHEMA.md](presets/SCHEMA.md) — preset JSON 契約
- [docs/USAGE-HAZAMA-FM.md](docs/USAGE-HAZAMA-FM.md) — Hazama FM ユーザーマニュアル
- [docs/USAGE-MUSIC-CORE-RIG.md](docs/USAGE-MUSIC-CORE-RIG.md) — Music Core Rig ユーザーマニュアル
