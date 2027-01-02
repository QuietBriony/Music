# Cross-Repo Listening Review Round

## 一巡ごとに感想を次の改善へ戻す

2026-12-20　アプリの「試聴メモ」から開くと、聴いていた曲や画面が選ばれる。Tabascoは「比較位置を固定」した秒数と演奏の選択（調和・Dub・ドラム練習・再演など）、Namimaは景色と映像、ChillはRadioとTrioを区別する。音色や演奏そのものは記録しない。

「残したい」に基準をひとつ、「調整したい」か「再生の不具合」に気になることを一件ずつ置く。「聴き直す」から再度開き、良くなった項目だけ確認済みにする。確認状態はいつでも戻せる。「調整点と残したい音をまとめる」で内容を確認してから手動でコピーする。非公開のメモを自動で開発側に送らない。

[Listen](../listen.html)のバンド・ダブ・テクノ・静かな音から、前回の指摘に合う曲と比較箇所を選ぶ。[試聴メモ](../lyric-lab.html#listen-notes)では同じ演奏先の感想を続けて読める。Deskは段取り、本人の非公開メモは作品棚で扱う。

1. このチャットで受け取った感想を、作品・聴き方・秒数・端末で照合する。残す音と変えたい点を読み分ける。聴感と再生不具合を別々に扱う。
2. 再現できる操作上の問題、または本人が挙げた音の問題を一つ直す。影響する隣の演奏経路も通しで確認し、変更点と確認結果を既存の作業記録へ戻す。
3. 同じ曲・同じ箇所を開くリンクをこのチャットへ返す。本人の聴き直しは同じメモに追記できる。未試聴の判定は保留する。納品音源の採否は対象作品の既存の非公開カタログへ戻す。

## Purpose

Use this guide before choosing the next Music Stack runtime or tuning PR.

The goal is to listen across `namima`, `chill`, and `drum-floor` without
flattening them into `Music`. Each repo keeps its own score language and the
next PR is selected from human notes, not from inventory momentum.

## Local review server

When reviewing the local `music-stack` workspace, serve the cluster root:

```text
C:\workspace\music-stack
```

Preferred local URL:

```text
http://127.0.0.1:8130/
```

Use cluster-root serving because `chill/session.html` may load the optional
`drum-floor` adapter through `/drum-floor/...`.

## Review order

### 1. namima

- URL: `http://127.0.0.1:8130/namima/`
- Touch the water to start (the first sound comes from where you touch).
- Listen to one calm pass.
- Tap lightly.
- Save `TRACE`.
- Use `namima/docs/ambient-listening-scorecard.md`.

Decision signal:

- choose `namima` only if ambient safety, water / garden feel, or touch
  softness has a clear human-reviewed weakness.

### 2. chill

- URL: `http://127.0.0.1:8130/chill/session.html`
- Start with `START` only.
- Add `BASS`, then remove it halfway through the bar. Listen for stray attacks.
- Test `AUTO` only if judging flow.
- Try optional `DRUMS` online. Verify DRUMS off and STOP during a bar and during loading, then restart.
- Save the local listening score.
- Use `chill/docs/listening-score-review.md`.

Decision signal:

- choose `chill` only if quiet-trio flow, fatigue, bass support, or recipe
  confidence has a clear human-reviewed weakness.

### 3. drum-floor

- URL: `http://127.0.0.1:8130/drum-floor/`
- Use standalone browser preview first.
- Open the development panel only if scoring.
- Use the score command panel as metadata-only review support.
- Do not run promotion unless a separate promotion request can name a small,
  reversible pattern-frame change.

Decision signal:

- choose `drum-floor` only when there is a strong groove score plus a precise
  `next_hint`.

## Cluster decision rule

After listening, choose exactly one:

- `namima` mood-profile tuning or scorecard/docs refinement
- `chill` tiny quiet-parameter tuning, docs refinement, or recipe-export
  validation
- `drum-floor` promotion-request candidate
- hold

Do not start a multi-repo tuning PR.

## Reviewing Music itself

This guide covers the sibling repos. To review a `Music` (conductor) recording
pass — Core Rig, Hazama FM, or Bandroom color — use
`docs/recording-review-scorecard.md`. It scores the same five machine
`self_review` axes by ear and reconciles machine vs human so disagreement drives
the next tuning PR.

## What Music should do

`Music` should remain the conductor:

- read repo-specific review outcomes
- keep packet / sidecar / trace coordination metadata-only
- avoid absorbing sibling repo identities
- turn approved outcomes into small repo-specific PRs

`Music` should not:

- consume `namima` TRACE directly before human review
- turn `chill` into a Music mode without a separate decision
- promote `drum-floor` pattern frames automatically
- treat localStorage, generated commands, or fixture JSON as accepted truth

## 公開と本人の試聴

任された通常の修正は、対象の最終版で全件検査・差分確認を済ませ、既存の本番とPWAへ反映してから聴く。実機での感想は次の調整に使う。自動検査の結果と本人の聴感は分けて残す。

## Separate decisions

- before consuming sibling review metadata in `Music`
- before recipe re-export or recipe default changes
- before pattern-frame promotion
- before live, MIDI, DAW, VCV, EP-133, audio asset, sample, dependency, or
  workflow work
