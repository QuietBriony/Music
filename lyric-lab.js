const STORAGE_KEY = "music-stack.lyric-lab.v1";
const LIBRARY_KEY = "music-stack.lyric-lab.library.v1";
const SYNC_TOKEN_KEY = "music-stack.lyric-lab.sync-token.v1";
const BACKUP_KEY = "music-stack.lyric-lab.backup-at.v1";
const INTAKE_PROMPT = `私は沖縄ローカルの視点から、歌詞を作るための思想体系を蒸留したいです。

扱いたいテーマは、
ねじれた政局、公共事業依存、基地問題、日本自体の問題、アメリカへの憎悪と憧れと現実のアホさ、地上戦の悲惨さ、先祖への敬意、現代のウチナーンチュとは何か、琉球とは何か、軽々しく言えない独立、です。

ただし、政治スローガンにはしたくありません。
沖縄記号にもしたくありません。
説教ではなく、生活、夜、酒場、小箱、家族、風土、文化を回す立場から滲ませたいです。

私に質問しながら、
1. 私の思想の核
2. 言ってはいけないこと
3. 歌詞にしていい距離感
4. 使える語彙
5. 避けたい語彙
6. 歌詞プリセットにできる世界観
に整理してください。
一問ずつ深く聞いてください。`;

const PRODUCTION_SOURCES = {
  notes: { label: "ネタ断片", linkLabel: "制作元を開く", urlLabel: "制作元URL（任意）" },
  "voice-memo": { label: "ボイスメモ", linkLabel: "元メモを開く", urlLabel: "ボイスメモURL" },
  bandlab: { label: "BandLab", linkLabel: "BandLabを開く", urlLabel: "BandLabプロジェクトURL" },
  "ace-step": { label: "ACE-Step", linkLabel: "ACE-Step素材を開く", urlLabel: "ACE-Step素材URL" },
  "band-room": { label: "Band Room", linkLabel: "Band Room素材を開く", urlLabel: "Band Room素材URL" },
  other: { label: "その他", linkLabel: "制作元を開く", urlLabel: "制作元URL（任意）" }
};

const PRODUCTION_TARGETS = {
  "ace-step": "ACE-Step",
  bandlab: "BandLab",
  suno: "Suno",
  "band-room": "Band Room"
};

const $ = (id) => document.getElementById(id);

const state = {
  reroll: 0,
  result: null,
  currentId: null,
  library: [],
  librarySearch: "",
  cloudStatus: "idle",
  cloudLoaded: false
};

const imageBanks = {
  quiet: [
    "静かな床だけが",
    "冷えた窓の前で",
    "声になる前の場所で",
    "息を半分だけ残して"
  ],
  heat: [
    "古い火がまだ鳴っている",
    "冷めた熱が手の中で光る",
    "燃え残りだけが拍を打つ",
    "熱は低くなって強くなる"
  ],
  green: [
    "名づける前から緑は濃くなる",
    "部屋のすみで緑が返事をする",
    "みどりの影が少しだけ深くする",
    "葉のない緑がまだ増える"
  ],
  time: [
    "半ばを過ぎてから始まりが開く",
    "時計だけがまじめに働く",
    "終わりのふりをして朝が残る",
    "遅れたままの拍が正しくなる"
  ],
  play: [
    "遊びだけがまだ説明を拒む",
    "まじめな顔をまたいで進む",
    "回らないまま軽くなる",
    "戻らないまま名前になる"
  ],
  odd: [
    "中心なんてない、指だけが残る",
    "ありうるものだけが変な顔をする",
    "便利な口の奥で不便が育つ",
    "わかる前の風が通り抜ける"
  ]
};

const keywordReplies = [
  { test: /中心|指/, lines: ["円の外側で雨が形を変える", "中心なんてない、指だけが残る"] },
  { test: /半ば|とわ|永遠|憧/, lines: ["半ばを過ぎてから始まりが開く", "終わりのふりをして緑は濃くなる"] },
  { test: /静け|熱|覚ま/, lines: ["冷めた熱が手の中で光る", "静かな床だけがまだ拍を持つ"] },
  { test: /便利|hook|loop/i, lines: ["便利な耳をしまう", "不便なままで loop"] },
  { test: /みどり|緑|植物|代弁者/, lines: ["名づける前から緑は濃くなる", "部屋のすみで緑が返事をする"] },
  { test: /遊|回ら|戻ら|ヒトトビ/, lines: ["遊びだけがまだ説明を拒む", "回らないまま軽くなる"] },
  { test: /みざる|いわざる|きかざる|見ざる|言わざる|聞かざる/, lines: ["見ないふりの奥で目が濡れる", "言わない舌の上で言葉だけが育つ"] },
  { test: /stupid|genius|mind/i, lines: ["Live like stupid", "genius free", "mindblowing"] },
  { test: /感謝|かんしゃ|われら/, lines: ["かんしゃ", "われら", "みどりの代弁者"] },
  { test: /基地|アメリカ|日本|琉球|独立|地上戦|先祖|ウチナーンチュ|公共事業|政局/, lines: ["軽く言えない言葉だけが残る", "生活の床で歴史がまだ鳴る", "旗の手前で息を整える"] }
];

const directionProfiles = {
  hitotobi: {
    label: "ヒトトビ prayer",
    suno: "Japanese alternative rock, collective vocal, dry drums, bass-forward room, loose band feel",
    banks: [
      "静けさのなかで熱を覚ます",
      "円の外側で雨が形を変える",
      "名づける前から緑は濃くなる",
      "遊びだけがまだ説明を拒む"
    ],
    bridge: ["中心なんてない", "指だけが残る", "半ば過ぎてから始まりが開く"],
    close: ["回らない", "戻らない", "ヒトトビ"],
    keywordReplies: []
  },
  rave: {
    label: "rave fragments",
    suno: "late-night spoken techno, motorik pulse, warehouse bass, fragmentary Japanese-English chant, no named artist reference",
    banks: [
      "駅の光がまだ走っている",
      "two more minutes in the tunnel",
      "青い看板だけが名前を覚えてる",
      "低い bass が床をまっすぐにする",
      "we move without a witness",
      "neon rain on the inside"
    ],
    bridge: ["地下道の風", "番号だけの朝", "pulse が先に歩く", "言葉はまだ曲がっている"],
    close: ["loop city", "pulse が先に歩く", "朝まで言わない"],
    keywordReplies: [
      { test: /駅|電車|地下|夜|道路|街/, lines: ["駅の光がまだ走っている", "地下道の風が beat を運ぶ"] },
      { test: /走|飛|回|loop|hook/i, lines: ["pulse が先に歩く", "two more minutes in the tunnel"] }
    ]
  },
  folk: {
    label: "soil chant",
    suno: "rough folk chant, hand percussion, low group vocal, field-recording texture, simple repeated hook",
    banks: [
      "土の匂いが言葉を遅くする",
      "手のひらの線で朝を測る",
      "古い歌だけがまだ水を知ってる",
      "石の下で拍が眠っている"
    ],
    bridge: ["土に返す名前", "手拍子の影", "水のない川", "小さい火を囲む"],
    close: ["土に返す", "小さい火を囲む", "まだ歌になる"],
    keywordReplies: [
      { test: /土|川|石|火|水|草|緑/, lines: ["土の匂いが言葉を遅くする", "古い歌だけがまだ水を知ってる"] }
    ]
  },
  city: {
    label: "night bus",
    suno: "night bus pop, spoken-sung vocal, soft synth bass, dry snare, city-window melancholy",
    banks: [
      "終電の窓に顔が溶ける",
      "コンビニの光で息を整える",
      "ビルの隙間で朝が待っている",
      "誰もいない交差点が返事をする"
    ],
    bridge: ["終電の窓", "コンビニの光", "交差点の返事", "朝までの短い距離"],
    close: ["窓に残る", "朝までの短い距離", "まだ帰らない"],
    keywordReplies: [
      { test: /夜|窓|街|バス|駅|朝/, lines: ["終電の窓に顔が溶ける", "誰もいない交差点が返事をする"] }
    ]
  },
  noise: {
    label: "noise memo",
    suno: "lo-fi noise rock, clipped spoken vocal, unstable guitar texture, heavy room tone, chant hook",
    banks: [
      "録音の端が少し焼けている",
      "声の外側でノイズが座る",
      "切れたテープがまだ拍を数える",
      "歪みの奥に小さい祈りがある"
    ],
    bridge: ["録音の端", "切れたテープ", "歪みの奥", "声の外側"],
    close: ["録音の端", "声だけ残る", "まだ消さない"],
    keywordReplies: [
      { test: /録音|声|メモ|ノイズ|歪|テープ/, lines: ["録音の端が少し焼けている", "声の外側でノイズが座る"] }
    ]
  }
};

const tasteProfiles = {
  "era-rap": {
    label: "時代感 rap",
    suno: "long-view Japanese spoken rap, hard-earned optimism, documentary city detail, no artist imitation",
    banks: [
      "時代は変わる、でも足跡は消えない",
      "昨日の傷を今日の地図にする",
      "沈黙のあとで言葉が腰を上げる",
      "街の角で未来が小さく咳をする"
    ],
    hook: ["時代は変わる", "変わらない火を持つ", "ここからまた歩く"],
    bridge: ["古い地図の端", "次の朝の重さ", "声を失くした交差点"]
  },
  okinawa: {
    label: "沖縄 roots",
    suno: "Okinawan local roots without beach imagery, humid night streets, low rap vocal, eisa pulse, local venue memory, respectful dialect accents",
    banks: [
      "湿った夜が声をほどく",
      "うちなーの路地に低い太鼓が残る",
      "小箱の外で汗が言葉を冷ます",
      "先祖の影がアスファルトを歩く"
    ],
    hook: ["ニフェーデービル", "島から鳴る", "いちゃりばちょーでー"],
    bridge: ["エイサーの遠い太鼓", "夜の路地", "うちなーの湿度", "小箱の残響"]
  },
  psych: {
    label: "サイケ band",
    suno: "Japanese psychedelic band, loose groove, surreal chorus, dry guitar, hypnotic repetition",
    banks: [
      "部屋が少しだけ回りはじめる",
      "笑っている壁に名前を預ける",
      "昼の夢がアンプの奥で伸びる",
      "まっすぐな道が急に揺れる"
    ],
    hook: ["揺れている", "まだ醒めない", "名前だけが浮く"],
    bridge: ["回る部屋", "昼の夢", "アンプの奥", "揺れる道"]
  },
  grunge: {
    label: "grunge raw",
    suno: "raw alternative rock, cracked melody, loud-soft dynamics, dry room drums, simple wounded hook",
    banks: [
      "錆びた声で朝をこする",
      "破れたシャツに雨が残る",
      "きれいな嘘だけ先に壊れる",
      "小さい怒りが喉で寝ている"
    ],
    hook: ["まだ壊れてない", "汚れたままで光る", "声だけ残る"],
    bridge: ["錆びた声", "破れた朝", "小さい怒り", "乾いた雨"]
  },
  abstract: {
    label: "abstract electronic",
    suno: "abstract electronic pop, fractured rhythm, micro-texture, warm pads, human voice inside machine noise",
    banks: [
      "数字の雨がまぶたに落ちる",
      "壊れた拍が先に眠る",
      "波形の中で名前がほどける",
      "機械の隙間に体温がある"
    ],
    hook: ["壊れた拍", "まだ人間", "波形の中"],
    bridge: ["数字の雨", "ほどける名前", "機械の隙間", "体温のノイズ"]
  },
  dusty: {
    label: "dusty swing",
    suno: "dusty hip-hop swing, warm bass, off-grid drums, smoke-stained soul sample feel, intimate vocal",
    banks: [
      "少し遅れた拍が胸に合う",
      "埃っぽいコードで夜がほどける",
      "低いベースが言葉を丸くする",
      "古いレコードの奥で朝が笑う"
    ],
    hook: ["遅れた拍で", "まだ揺れてる", "夜がほどける"],
    bridge: ["埃っぽいコード", "丸いベース", "古いレコード", "遅れた拍"]
  },
  classic: {
    label: "classic pop",
    suno: "classic melodic pop, clean chord movement, tight chorus, bittersweet harmony, simple memorable refrain",
    banks: [
      "短い言葉で朝が開く",
      "手を振るだけでメロディになる",
      "遠い場所ほど近く歌える",
      "昨日の影に光を置く"
    ],
    hook: ["短い言葉で", "また会える", "光を置く"],
    bridge: ["朝が開く", "手を振る", "遠い場所", "昨日の影"]
  }
};

const dialectLines = {
  light: ["ニフェーデービル", "うちなーの夜", "島ぬ湿度", "いちゃりばちょーでー"],
  deep: ["ニフェーデービル", "うちなーぬ夜", "島ぬ湿度", "いちゃりばちょーでー", "肝どんどん", "路地ぬ影"]
};

const worldviewProfiles = {
  gap: {
    label: "夜の隙間",
    suno: "night-gap philosophy, bar-to-bar walking, loose nocturnal fragments, intoxicated but lucid",
    banks: [
      "夜の隙間だけを歩いていた",
      "看板の明かりが考えを薄くする",
      "飲み歩いた道が地図より正しい",
      "ドープな流れに名前を預ける"
    ],
    hook: ["夜の隙間", "まだ歩ける", "地図より正しい"],
    bridge: ["看板の明かり", "飲み歩いた道", "ドープな流れ", "名前を預ける"]
  },
  "rave-memory": {
    label: "小箱 / rave残り香",
    suno: "small-club techno afterglow, leftover rave culture, close-room bass, sweaty memory, no nostalgia gloss",
    banks: [
      "昔の小箱に低音だけが残る",
      "レイブの残り香が服から抜けない",
      "フロアの端で朝が小さく歪む",
      "テキーラの熱が拍をずらす"
    ],
    hook: ["小箱の残り香", "まだ鳴ってる", "朝までずれる"],
    bridge: ["昔の小箱", "レイブの残り香", "フロアの端", "テキーラの熱"]
  },
  "band-lineage": {
    label: "バンド文化圏",
    suno: "post-punk and hardcore local band lineage, earnest room, clean rock melody under rough guitars",
    banks: [
      "みんな一所懸命に音を鳴らしていた",
      "十八のライブがまだ身体に残る",
      "ポストパンクの影で制服の汗が乾く",
      "きれいなロックが歪みの奥で光る"
    ],
    hook: ["一所懸命", "まだ身体に残る", "歪みの奥で光る"],
    bridge: ["十八のライブ", "ポストパンクの影", "ハードコアの床", "きれいなロック"]
  },
  "return-home": {
    label: "帰郷 / 地元に溶ける",
    suno: "returning-home narrative, Tokyo distance, local re-entry, awkward social rounds, slow belonging",
    banks: [
      "内地の耳だけがまだ尖っていた",
      "地元に溶けるまで時間がかかった",
      "顔を出す場所ごとに言葉が変わる",
      "帰ってきたのに少し遠かった"
    ],
    hook: ["帰ってきた", "まだ遠かった", "溶けていく"],
    bridge: ["内地の耳", "地元の速度", "顔を出す夜", "少し遠い帰り道"]
  },
  "family-climate": {
    label: "家族 / 風土を創る",
    suno: "family-shift worldview, grounded values, nature after nightlife, cultural soil-building, quiet resolve",
    banks: [
      "子どもの寝息で価値観が変わる",
      "自然の細部が急に大きくなる",
      "遊びの後ろに責任が立っている",
      "風土を創る手つきで朝を選ぶ"
    ],
    hook: ["価値観が変わる", "風土を創る", "朝を選ぶ"],
    bridge: ["子どもの寝息", "自然の細部", "責任の影", "朝を選ぶ手"]
  },
  "culture-role": {
    label: "文化を回す立場",
    suno: "cultural stewardship, local organizer perspective, keeping scenes alive, mature but playful",
    banks: [
      "文化を回す側に立ってしまった",
      "遊びを続けるには場所を守る",
      "誰かの夜を次の朝へ渡す",
      "立場だけが先に大人になる"
    ],
    hook: ["文化を回す", "場所を守る", "遊びを続ける"],
    bridge: ["回す側の手", "場所を守る夜", "誰かの朝", "先に大人になる立場"]
  },
  "uchinanchu-now": {
    label: "現代ウチナーンチュ",
    suno: "contemporary Uchinanchu perspective, local daily life, political weight held indirectly, no postcard Okinawa",
    banks: [
      "現代のうちなーんちゅが夜の底で息をする",
      "軽い言葉ほど土地に弾かれる",
      "生活の床で歴史がまだ鳴る",
      "名前にする前の島が胸で重くなる"
    ],
    hook: ["軽く言えない", "生活の床で", "まだ鳴ってる"],
    bridge: ["現代のうちなーんちゅ", "土地に弾かれる言葉", "名前にする前の島", "生活の床"]
  },
  "base-life": {
    label: "基地と生活",
    suno: "base issue from daily-life distance, low anger, documentary fragments, no slogan chant, grounded Okinawan locality",
    banks: [
      "基地の影が生活の横で乾いている",
      "慣れたふりだけが依存を隠す",
      "遠い国の音が窓の外を通る",
      "怒りは声になる前に茶碗を洗う"
    ],
    hook: ["生活の横で", "慣れたふり", "声になる前"],
    bridge: ["基地の影", "依存を隠すふり", "遠い国の音", "茶碗を洗う怒り"]
  },
  "america-distance": {
    label: "アメリカ距離感",
    suno: "ambivalent America distance, hate admiration and absurd reality, dry humor, street-level observation, no easy judgment",
    banks: [
      "憎しみと憧れが同じ看板で光る",
      "近づく気もしないから最近はわからない",
      "アメリカの夢だけが酒で薄まる",
      "現実のアホさに笑って黙る"
    ],
    hook: ["憎しみと憧れ", "最近はわからない", "笑って黙る"],
    bridge: ["同じ看板", "近づかない距離", "薄まる夢", "現実のアホさ"]
  },
  "ancestor-groundwar": {
    label: "先祖 / 地上戦",
    suno: "ancestor respect and ground-war memory, restrained elegy, low collective voice, never exploitative, no spectacle",
    banks: [
      "地上戦の話は声を低くする",
      "先祖の前で冗談だけが姿勢を直す",
      "悲惨という言葉ではまだ足りない",
      "祈りは派手な音を嫌う"
    ],
    hook: ["声を低くする", "まだ足りない", "姿勢を直す"],
    bridge: ["地上戦の話", "先祖の前", "足りない言葉", "派手な音を嫌う祈り"]
  },
  "ryukyu-care": {
    label: "軽々しく言えない琉球",
    suno: "careful Ryukyu identity, sovereignty questions held at a distance, unresolved thought, no easy independence slogan",
    banks: [
      "琉球という言葉を軽く置けない",
      "独立は旗より先に沈黙を連れてくる",
      "言い切れない場所で考え続ける",
      "歴史の名前が喉で止まる"
    ],
    hook: ["軽く置けない", "言い切れない", "考え続ける"],
    bridge: ["琉球という言葉", "旗より先の沈黙", "言い切れない場所", "喉で止まる歴史"]
  },
  "twisted-politics": {
    label: "ねじれた政局",
    suno: "twisted local politics, public-works dependency, cynical but humane, indirect spoken lyric, everyday civic fatigue",
    banks: [
      "ねじれた政局が朝刊の端で乾く",
      "公共事業の椅子に誰も依存と書かない",
      "体制という言葉が生活費の顔をする",
      "怒る前に予定表だけが埋まる"
    ],
    hook: ["ねじれてる", "依存と書かない", "生活費の顔"],
    bridge: ["朝刊の端", "公共事業の椅子", "生活費の顔", "埋まる予定表"]
  }
};

function directionProfile(value) {
  return directionProfiles[value] || directionProfiles.hitotobi;
}

function tasteProfile(value) {
  return tasteProfiles[value] || tasteProfiles["era-rap"];
}

function worldviewProfile(value) {
  return worldviewProfiles[value] || worldviewProfiles.gap;
}

function stripMarkdownLead(line) {
  return String(line || "")
    .replace(/^\s*(#{1,6}\s*|[-*•]\s*|\d+[.)]\s*)/, "")
    .replace(/^["'「『]|["'」』]$/g, "")
    .trim();
}

function cleanDistillContent(value) {
  return stripMarkdownLead(value)
    .replace(/\s+/g, " ")
    .replace(/^(私の)?(思想の核|言ってはいけないこと|歌詞にしていい距離感|使える語彙|避けたい語彙|歌詞プリセットにできる世界観|世界観|禁句|語彙|距離感|核|立場)[：:]\s*/, "")
    .trim();
}

function compactPhrase(value, max = 34) {
  const cleaned = cleanDistillContent(value);
  if (!cleaned) return "";
  if (charLength(cleaned) <= max) return cleaned;
  const fragment = cleaned
    .split(/[。.!?！？；;]/)
    .map((item) => item.trim())
    .find((item) => charLength(item) >= 3 && charLength(item) <= max);
  if (fragment) return fragment;
  return [...cleaned].slice(0, max).join("").trim();
}

function distillModeFor(line, current) {
  const head = line.replace(/[：:].*$/, "");
  if (/禁句|避けたい|避ける|言ってはいけ|言わない|NG|したくない|スローガン|記号|説教|avoid|guardrail|forbidden|risk|do not/i.test(head)) return "avoid";
  if (/使える語彙|語彙|言葉|ワード|vocabulary|terms|words/i.test(head)) return "terms";
  if (/距離感|温度|扱い|スタンス|distance|temperature|stance/i.test(head)) return "distance";
  if (/世界観|プリセット|モード|worldview|preset|mode/i.test(head)) return "presets";
  if (/核|思想|立場|テーマ|core|kernel|position|theme/i.test(head)) return "core";
  return current;
}

function isDistillNoise(line) {
  return !line ||
    /^一問ずつ/.test(line) ||
    /^私に質問/.test(line) ||
    /^扱いたいテーマ/.test(line) ||
    /^ただし/.test(line) ||
    /^に整理/.test(line);
}

function splitDistillChunks(line, mode) {
  const clean = cleanDistillContent(line);
  if (!clean || isDistillNoise(clean)) return [];
  const shouldSplit = mode === "terms" || mode === "avoid" || /[。.!?！？；;、,／/・]/.test(clean);
  const chunks = shouldSplit
    ? clean.split(/[。.!?！？；;、,／/・]/)
    : [clean];
  return chunks
    .map((item) => compactPhrase(item, mode === "avoid" ? 42 : 34))
    .filter((item) => charLength(item) >= 2);
}

function distillSections(text) {
  const sections = {
    core: [],
    distance: [],
    terms: [],
    avoid: [],
    presets: []
  };
  let mode = "core";
  const lines = String(text || "")
    .replace(/\r/g, "")
    .replace(/\\n/g, "\n")
    .split("\n")
    .map(stripMarkdownLead)
    .filter(Boolean);

  for (const rawLine of lines) {
    const nextMode = distillModeFor(rawLine, mode);
    const hasLabel = nextMode !== mode && /[：:]/.test(rawLine);
    const inlineAvoid = nextMode !== "presets" && /したくない|避け|禁句|言いたくない|軽々しく|スローガン|記号|説教/.test(rawLine);
    mode = nextMode;
    const target = inlineAvoid ? "avoid" : mode;
    const content = hasLabel ? rawLine.replace(/^[^：:]+[：:]\s*/, "") : rawLine;
    for (const chunk of splitDistillChunks(content, target)) sections[target].push(chunk);
  }

  for (const key of Object.keys(sections)) sections[key] = unique(sections[key]);
  return sections;
}

function distillProfile(text) {
  const sections = distillSections(text);
  const avoid = sections.avoid.slice(0, 16);
  const anchors = unique([
    ...sections.core,
    ...sections.distance,
    ...sections.terms,
    ...sections.presets
  ]).filter((item) => !avoid.some((bad) => item.includes(bad) || bad.includes(item))).slice(0, 18);
  const active = Boolean(String(text || "").trim());
  const fallback = anchors.length ? anchors : [];
  const hook = fallback.filter((line) => charLength(line) <= 14).slice(0, 4);
  return {
    active,
    label: active ? "蒸留メモ" : "",
    anchors,
    avoid,
    banks: fallback.slice(0, 8),
    hook: hook.length ? hook : fallback.slice(0, 3),
    bridge: fallback.slice(0, 8),
    suno: active
      ? `distilled personal worldview anchors, indirect political weight, daily-life images, avoid slogans${avoid.length ? `, guardrails: ${avoid.slice(0, 5).join(", ")}` : ""}`
      : "",
    sections
  };
}

function mergeWorldview(base, distill) {
  if (!distill.active) return { ...base, distill };
  return {
    ...base,
    label: `${base.label} + 蒸留`,
    suno: `${base.suno}, ${distill.suno}`,
    banks: unique([...distill.banks, ...base.banks]),
    hook: unique([...distill.hook, ...base.hook]),
    bridge: unique([...distill.bridge, ...base.bridge]),
    distill
  };
}

function worldviewForControls(controls) {
  return mergeWorldview(worldviewProfile(controls.worldview), distillProfile(controls.distill));
}

function hashString(value) {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  return function random() {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(list, random) {
  if (!list.length) return "";
  return list[Math.floor(random() * list.length) % list.length];
}

function unique(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item.trim());
  }
  return out;
}

function uniqueWithBreaks(lines) {
  const seen = new Set();
  return lines.filter((line) => {
    if (!line) return true;
    const key = line.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function splitSeed(text) {
  return unique(
    text
      .replace(/\r/g, "")
      .replace(/\\n/g, "\n")
      .split(/\n|\s+\/\s+/)
      .map((line) => line.trim())
      .filter(Boolean)
  );
}

function hasEnglish(line) {
  return /[A-Za-z]{2,}/.test(line);
}

function charLength(line) {
  return [...line.replace(/\s+/g, "")].length;
}

function isMantra(line) {
  return charLength(line) <= 9 ||
    /みざる|いわざる|きかざる|見ざる|言わざる|聞かざる|われら|かんしゃ|ヒトトビ|hook|loop|stupid|genius|mind/i.test(line);
}

function classify(lines) {
  const english = lines.filter(hasEnglish);
  const mantras = lines.filter(isMantra);
  const hooks = lines.filter((line) =>
    /静け|熱|楽し|そこんとこ|われら|かんしゃ|ヒトトビ|回ら|戻ら|終わら|hook|loop/i.test(line)
  );
  const images = lines.filter((line) =>
    /中心|円|雨|川|影|石|虫|緑|窓|植物|夜|時計|草|風|火|耳|目|口|舌|太鼓|鳥|人/.test(line)
  );
  const body = lines.filter((line) => !mantras.includes(line) && !english.includes(line));
  return {
    lines,
    english,
    mantras: unique(mantras),
    hooks: unique(hooks.length ? hooks : mantras),
    images: unique(images),
    body: unique(body.length ? body : lines)
  };
}

function inferTitle(inputTitle, parts) {
  const explicit = inputTitle.trim().split(/\r?\n/)[0].slice(0, 64).trim();
  if (explicit) return explicit;
  const hitotobi = parts.lines.find((line) => /ヒトトビ|ひとつ飛び|ひととび/.test(line));
  if (hitotobi) return "ヒトトビ";
  const short = parts.mantras.find((line) => !hasEnglish(line) && charLength(line) >= 3);
  if (short) return short.replace(/[、。,.]/g, "");
  return "Untitled";
}

function replyFor(line, random, weird, profile = directionProfiles.hitotobi, taste = tasteProfiles["era-rap"], worldview = worldviewProfiles.gap) {
  const directionMatches = (profile.keywordReplies || []).filter((item) => item.test.test(line));
  if (directionMatches.length) return pick(pick(directionMatches, random).lines, random);
  const matches = keywordReplies.filter((item) => item.test.test(line));
  if (matches.length) return pick(pick(matches, random).lines, random);
  const bankNames = Object.keys(imageBanks);
  const fallbackBank = imageBanks[pick(bankNames, random)] || imageBanks.odd;
  const bank = random() > 0.62 && worldview.banks?.length
    ? worldview.banks
    : random() > 0.45 && taste.banks?.length
    ? taste.banks
    : profile.banks?.length && random() > 0.28
      ? profile.banks
      : fallbackBank;
  if (weird > 70 && random() > 0.55) return pick(imageBanks.odd, random);
  return pick(bank, random);
}

function buildPairLines(sourceLines, count, random, weird, profile, taste, worldview) {
  const seeds = sourceLines.length ? sourceLines : ["まだ歌になる前の断片"];
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const seed = seeds[i % seeds.length];
    let response = replyFor(seed, random, weird, profile, taste, worldview);
    const seedLower = seed.toLowerCase();
    const responseLower = response.toLowerCase();
    if (responseLower === seedLower || seedLower.includes(responseLower) || responseLower.includes(seedLower)) {
      response = pick(worldview.banks?.length ? worldview.banks : taste.banks?.length ? taste.banks : profile.banks?.length ? profile.banks : imageBanks.odd, random);
    }
    out.push(seed);
    out.push(response);
  }
  return out;
}

function cleanCollective(lines, voice) {
  if (voice === "personal") return lines;
  return lines.map((line) =>
    line
      .replace(/\bI am\b/gi, "we are")
      .replace(/\bI'm\b/gi, "we're")
      .replace(/\bmy\b/gi, "our")
      .replace(/俺[はの]?/g, "")
      .replace(/僕[はの]?/g, "")
      .replace(/私[はの]?/g, "")
      .replace(/\s{2,}/g, " ")
      .trim()
  ).filter(Boolean);
}

function dialectStack(mode) {
  return dialectLines[mode] || [];
}

function buildHook(parts, title, random, taste, dialect, worldview, profile = directionProfiles.hitotobi) {
  const source = parts.hooks.length ? parts.hooks : parts.mantras;
  const hasCollective = parts.lines.some((line) => /われら/.test(line));
  const hasGreen = parts.lines.some((line) => /緑|みどり|代弁者/.test(line));
  const isHitotobi = profile === directionProfiles.hitotobi;
  const hook = [];
  const localLines = [
    ...taste.hook,
    ...worldview.hook,
    ...dialectStack(dialect)
  ];
  const quiet = source.find((line) => /静け/.test(line)) || "静けさのなかで";
  const heat = source.find((line) => /熱|覚ま/.test(line)) || "熱を覚まして";
  hook.push(quiet);
  hook.push(heat);
  hook.push(source.find((line) => /楽し/.test(line)) || pick(localLines, random) || "楽しめる");
  hook.push(source.find((line) => /そこんとこ/.test(line)) || "そこんとこ");
  hook.push("");
  const gratitude = source.find((line) => /かんしゃ|感謝/.test(line));
  if (gratitude && /(われら|みどり|緑|代弁者)/.test(gratitude)) {
    hook.push(gratitude);
  } else {
    hook.push(gratitude || (dialect !== "none" ? "ニフェーデービル" : hasCollective ? "かんしゃ" : "thank you"));
    hook.push(hasCollective ? "われら" : "nameless chorus");
    hook.push(hasGreen ? "みどりの代弁者" : pick(imageBanks.green, random));
  }
  hook.push("");
  const closeLines = isHitotobi
    ? [
        source.find((line) => /回ら/.test(line)) || "回らない",
        "ヒトトビ",
        "",
        source.find((line) => /戻ら|終わら/.test(line)) || "戻らない",
        "ヒトトビ"
      ]
    : [
        ...(profile.close || []).slice(0, 3),
        pick(localLines, random) || title
      ];
  hook.push("");
  hook.push(...closeLines);
  return uniqueWithBreaks(hook);
}

function section(title, lines) {
  return [`## ${title}`, "", ...lines, ""].join("\n");
}

// The question guides the writing. Only words the writer put on the page are sung.
function gestureLines({ scenery, gestureLine }) {
  return [scenery, gestureLine].map(text => text?.trim()).filter(Boolean).join("\n\n");
}

function buildDraft(parts, controls) {
  if (controls.form === "gesture") {
    const draft = gestureLines(controls) || controls.seed?.trim() || "";
    return { title: controls.title.trim() || draft.split("\n")[0].slice(0, 64), draft, hook: "" };
  }
  const profile = directionProfile(controls.direction);
  const taste = tasteProfile(controls.taste);
  const worldview = worldviewForControls(controls);
  const dialect = controls.dialect || "none";
  const seed = `${parts.lines.join("|")}|${controls.title}|${controls.direction}|${controls.taste}|${controls.dialect}|${controls.worldview}|${controls.distill}|${state.reroll}|${controls.heat}|${controls.weird}`;
  const random = mulberry32(hashString(seed));
  const title = inferTitle(controls.title, parts);
  const density = controls.form === "compact" ? 2 : controls.form === "chant" ? 3 : 4;
  const weird = Number(controls.weird);
  const bodyA = buildPairLines(parts.body, density, random, weird, profile, taste, worldview);
  const bodyA2 = buildPairLines(parts.body.slice(density), density, random, weird, profile, taste, worldview);
  const mantraStack = parts.mantras.length ? parts.mantras : parts.hooks;
  const englishStack = parts.english.length ? parts.english : ["Live like stupid", "genius free", "mindblowing"];
  const localStack = dialectStack(dialect);
  const hook = buildHook(parts, title, random, taste, dialect, worldview, profile);
  const bLines = uniqueWithBreaks([
    ...mantraStack.slice(0, controls.form === "chant" ? 6 : 3),
    "",
    ...worldview.banks.slice(0, 3),
    "",
    ...taste.banks.slice(0, 2),
    ...(localStack.length ? ["", ...localStack.slice(0, dialect === "deep" ? 3 : 1)] : []),
    "",
    ...profile.banks.slice(0, 2),
    "",
    "便利な耳をしまう",
    "便利な目を閉じる",
    "便利な口の中で",
    replyFor("便利", random, weird, profile, taste, worldview),
    "",
    ...englishStack.slice(0, 4),
    "",
    replyFor("わかる前", random, weird, profile, taste, worldview),
    replyFor("笑われる", random, weird, profile, taste, worldview)
  ]);
  const b2Lines = uniqueWithBreaks([
    ...mantraStack.slice(0, 3),
    "",
    "見ないふりの奥で",
    replyFor("みざる", random, weird, profile, taste, worldview),
    "言わない舌の上で",
    replyFor("いわざる", random, weird, profile, taste, worldview),
    "きかない耳の底で",
    replyFor("きかざる", random, weird, profile, taste, worldview),
    "",
    parts.lines.find((line) => /hook/i.test(line)) || "便利なネタを hook",
    "不便なままで loop",
    "",
    ...englishStack.slice(0, 3)
  ]);
  const bridgeLines = uniqueWithBreaks([
    ...profile.bridge,
    ...taste.bridge,
    ...worldview.bridge,
    ...localStack.slice(0, dialect === "deep" ? 4 : 2),
    "",
    replyFor("中心", random, weird, profile, taste, worldview),
    replyFor("ありうる", random, weird, profile, taste, worldview),
    "",
    replyFor("半ば", random, weird, profile, taste, worldview),
    "はじまりが開く",
    replyFor("緑", random, weird, profile, taste, worldview),
    "",
    "見ざる目で見る",
    "言わざる口で歌う",
    "聞かざる耳の中",
    replyFor("熱", random, weird, profile, taste, worldview)
  ]);
  const outro = uniqueWithBreaks([
    ...hook,
    "",
    ...mantraStack.slice(0, 3),
    "",
    ...englishStack.slice(0, 3),
    "",
    ...(profile.close || [title]).slice(0, controls.direction === "hitotobi" ? 3 : 2),
    controls.direction === "hitotobi" ? "ヒトトビ" : ""
  ]);
  const sections = controls.form === "compact"
    ? [
        section("A", cleanCollective(bodyA, controls.voice)),
        section("Hook", cleanCollective(hook, controls.voice)),
        section("Bridge", cleanCollective(bridgeLines, controls.voice)),
        section("Last Hook", cleanCollective(outro, controls.voice))
      ]
    : [
        section("A", cleanCollective(bodyA, controls.voice)),
        section("B", cleanCollective(bLines, controls.voice)),
        section("Hook", cleanCollective(hook, controls.voice)),
        section("A2", cleanCollective(bodyA2.length ? bodyA2 : bodyA, controls.voice)),
        section("B2", cleanCollective(b2Lines, controls.voice)),
        section("Bridge", cleanCollective(bridgeLines, controls.voice)),
        section("Last Hook / Outro", cleanCollective(outro, controls.voice))
      ];
  const draft = [`# ${title}`, "", ...sections].join("\n").replace(/\n{4,}/g, "\n\n\n").trim();
  return { title, draft, hook: cleanCollective(hook, controls.voice).join("\n") };
}

function productionSourceProfile(value) {
  return PRODUCTION_SOURCES[value] || PRODUCTION_SOURCES.notes;
}

function productionTargetLabel(value) {
  return PRODUCTION_TARGETS[value] || PRODUCTION_TARGETS["ace-step"];
}

function productionRouteLabel(controls) {
  return `${productionSourceProfile(controls.productionSource).label} → ${productionTargetLabel(controls.productionTarget)}`;
}

function normalizedSession(controls) {
  const bpm = Number(controls.bpm);
  const duration = Number(controls.duration);
  return {
    bpm: Number.isFinite(bpm) && bpm >= 30 && bpm <= 300 ? Math.round(bpm) : "auto",
    key: String(controls.key || "").trim() || "auto",
    duration: Number.isFinite(duration) && duration >= 15 && duration <= 600 ? Math.round(duration) : "auto",
    meter: String(controls.meter || "4/4")
  };
}

function buildProductionStyle(controls) {
  const profile = directionProfile(controls.direction);
  const taste = tasteProfile(controls.taste);
  const worldview = worldviewForControls(controls);
  const heat = Number(controls.heat);
  const weird = Number(controls.weird);
  const energy = heat > 72 ? "hot chorus, shouted group response" : heat < 35 ? "low heat, half-spoken close vocal" : "controlled heat, chant-like hook";
  const odd = weird > 65 ? "surreal but singable images, no explanation" : "plain words with strange edges";
  const dialect = controls.dialect === "deep"
    ? "with stronger Okinawan phrase accents, respectful and sparse"
    : controls.dialect === "light"
      ? "with light Okinawan phrase accents"
      : "standard Japanese lyrics";
  return `${profile.suno}, ${taste.suno}, ${worldview.suno}, ${energy}, ${odd}, ${dialect}`;
}

function productionMetadataLines(controls) {
  const session = normalizedSession(controls);
  const sourceUrl = normalizedSourceUrl(controls.sourceUrl);
  return [
    `route: ${productionRouteLabel(controls)}`,
    `source_type: ${controls.productionSource || "notes"}`,
    sourceUrl ? `source_url: ${sourceUrl}` : "source_url: none",
    `bpm: ${session.bpm}`,
    `key: ${session.key}`,
    `duration_seconds: ${session.duration}`,
    `time_signature: ${session.meter}`
  ];
}

function buildSuno(title, draft, controls) {
  const session = normalizedSession(controls);
  const timing = [
    session.bpm !== "auto" ? `${session.bpm} BPM` : "",
    session.key !== "auto" ? `key ${session.key}` : "",
    session.meter
  ].filter(Boolean).join(", ");
  return [
    "[Title]",
    title,
    "",
    "[Style of Music]",
    `${buildProductionStyle(controls)}, ${timing}`,
    "",
    "[Lyrics]",
    draft
  ].join("\n");
}

function aceStepMode(controls) {
  if (!normalizedSourceUrl(controls.sourceUrl)) return "Custom";
  if (controls.productionSource === "ace-step") return "Repaint or Remix";
  if (["bandlab", "band-room"].includes(controls.productionSource)) return "Remix";
  return "Custom with reference audio";
}

function buildAceStepPacket(title, draft, controls) {
  return [
    "[ACE-Step handoff]",
    `title: ${title}`,
    `mode: ${aceStepMode(controls)}`,
    `caption: ${buildProductionStyle(controls)}`,
    ...productionMetadataLines(controls),
    "audio_note: open or download the linked source manually; Lyric Lab does not upload audio",
    "",
    "[Lyrics]",
    draft,
    "",
    "[Review boundary]",
    "Use this as a vocal and arrangement demo. Keep only phrasing, melody, and structure that survive human review.",
    "Keep generated audio and lyric files outside the Music repository."
  ].join("\n");
}

function buildBandLabPacket(title, draft, controls, scene = null) {
  const sonicNotes = scene?.arrangement_notes?.sonic_notes || [];
  return [
    "[BandLab handoff]",
    `title: ${title}`,
    ...productionMetadataLines(controls),
    "",
    "[Arrangement intent]",
    `scene: ${scene?.scene_id || "not mapped"}`,
    `pressure: ${scene?.pressure || "not mapped"}`,
    ...prefixList(sonicNotes),
    "",
    "[Current lyric]",
    draft,
    "",
    "[Next pass]",
    "Import the selected demo or vocal take, align it to the session BPM, and revise the arrangement around the lyric sections.",
    "Export mixdowns or stems outside the repository, then return only reviewed metadata to Music Stack."
  ].join("\n");
}

function buildBandRoomPacket(title, controls, scene = null) {
  return [
    "[Band Room handoff / metadata only]",
    `title: ${title}`,
    ...productionMetadataLines(controls),
    `scene_id: ${scene?.scene_id || "not mapped"}`,
    `direction: ${directionProfile(controls.direction).label}`,
    `taste: ${tasteProfile(controls.taste).label}`,
    `worldview: ${worldviewForControls(controls).label}`,
    "lyric_reference: keep the lyric body in Lyric Lab",
    "audio_boundary: use a local or hosted render in an external stem slot; do not commit it to Music",
    "",
    "[Scene metadata]",
    scene ? JSON.stringify(scene, null, 2) : "none"
  ].join("\n");
}

function buildProductionPacket(title, draft, controls, scene = null) {
  if (controls.productionTarget === "bandlab") return buildBandLabPacket(title, draft, controls, scene);
  if (controls.productionTarget === "suno") return buildSuno(title, draft, controls);
  if (controls.productionTarget === "band-room") return buildBandRoomPacket(title, controls, scene);
  return buildAceStepPacket(title, draft, controls);
}

function prefixList(list) {
  return (list.length ? list : ["(none)"]).map((item) => `- ${item}`);
}

function sceneId(title, worldviewValue) {
  const prefix = String(worldviewValue || "scene")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "scene";
  const titleHash = hashString(title || "untitled").toString(36).slice(0, 6);
  return `${prefix}-${titleHash}`;
}

function sceneItems(list, max = 8) {
  return unique(list.map((item) => compactPhrase(item, 32)).filter(Boolean)).slice(0, max);
}

function defaultSceneRisks(controls) {
  const worldviewRisks = {
    "ancestor-groundwar": ["tragedy consumption", "ancestor as prop", "political slogan"],
    "base-life": ["dehumanized enemy", "clean anti-American slogan", "easy reconciliation"],
    "america-distance": ["clean judgment", "cartoon America", "faceless structure"],
    "ryukyu-care": ["light independence talk", "identity costume", "representative voice"],
    "twisted-politics": ["party-political sermon", "public-works caricature", "cynicism as pose"]
  };
  return sceneItems([
    "slogan",
    "tourism",
    "self-heroic explanation",
    controls.taste === "okinawa" ? "representative Okinawa voice" : "",
    controls.taste === "okinawa" ? "easy dialect decoration" : "",
    ...(worldviewRisks[controls.worldview] || [])
  ], 10);
}

function buildSceneMetadata(parts, title, controls) {
  const distill = distillProfile(controls.distill);
  const worldview = worldviewProfile(controls.worldview);
  const pressure = distill.sections.core[0] ||
    distill.sections.distance[0] ||
    worldview.hook[0] ||
    title;
  const imageCarriers = sceneItems([
    ...distill.sections.terms,
    ...parts.images,
    ...worldview.bridge
  ]);
  const riskFlags = sceneItems([
    ...distill.avoid,
    ...(distill.avoid.length ? [] : defaultSceneRisks(controls))
  ], 10);
  const titleSeeds = sceneItems([
    ...distill.sections.presets,
    ...parts.hooks,
    ...worldview.hook,
    title
  ], 8);
  const motifLabels = sceneItems([
    ...distill.anchors,
    ...parts.mantras,
    ...worldview.bridge
  ], 10);
  const mouthfeelNotes = sceneItems([
    ...parts.mantras,
    ...parts.english,
    ...distill.sections.terms
  ], 8);
  return {
    scene_id: sceneId(title, controls.worldview),
    status: "draft",
    source: "lyric-lab",
    no_lyrics: true,
    pressure,
    image_carriers: imageCarriers,
    distance: {
      speaker_position: distill.sections.distance[0] || "indirect witness, local but not representative",
      audience_filter: controls.taste === "okinawa" ? "okinawa-local / outside listener without tourist packaging" : "music-stack listener"
    },
    risk_flags: riskFlags,
    allowed_moves: sceneItems([
      "metadata-only",
      "daily-life image",
      "scene pressure",
      "guardrail-first prompt"
    ]),
    avoid_moves: riskFlags,
    usable_form: sceneItems([
      "scene_metadata",
      parts.hooks.length ? "hook_concept" : "",
      parts.mantras.length ? "spoken_sample_seed" : "",
      "production_handoff",
      "ep133_scene_logic"
    ]),
    phrase_seeds_as_metadata: {
      title_seeds: titleSeeds,
      motif_labels: motifLabels,
      mouthfeel_notes: mouthfeelNotes
    },
    arrangement_notes: {
      ep133_scene_logic: "commit this pressure field as a scene before mutating it",
      production_route: productionRouteLabel(controls),
      session: normalizedSession(controls),
      sonic_notes: sceneItems([
        directionProfile(controls.direction).label,
        tasteProfile(controls.taste).label,
        worldview.label
      ], 6)
    }
  };
}

function buildMap(parts, title, sourceUrl = "", direction = "hitotobi", tasteValue = "era-rap", dialect = "none", worldviewValue = "gap", distillText = "", scene = null) {
  const profile = directionProfile(direction);
  const taste = tasteProfile(tasteValue);
  const distill = distillProfile(distillText);
  const worldview = mergeWorldview(worldviewProfile(worldviewValue), distill);
  const sceneData = scene || buildSceneMetadata(parts, title, {
    title,
    sourceUrl,
    direction,
    taste: tasteValue,
    dialect,
    worldview: worldviewValue,
    distill: distillText
  });
  const productionSession = sceneData.arrangement_notes?.session || normalizedSession({});
  const lines = [
    `title: ${title}`,
    `direction: ${profile.label}`,
    `taste: ${taste.label}`,
    `dialect: ${dialect}`,
    `worldview: ${worldview.label}`,
    `scene_id: ${sceneData.scene_id}`,
    `no_lyrics: ${sceneData.no_lyrics}`,
    sourceUrl ? `source: ${sourceUrl}` : "source: (none)",
    `production_route: ${sceneData.arrangement_notes?.production_route || "ネタ断片 → ACE-Step"}`,
    `session: ${productionSession.bpm} BPM / ${productionSession.key} / ${productionSession.meter} / ${productionSession.duration}s`,
    "",
    "scene pressure:",
    `- ${sceneData.pressure || "(none)"}`,
    "",
    "image carriers:",
    ...prefixList(sceneData.image_carriers || []),
    "",
    "distance:",
    `- speaker_position: ${sceneData.distance?.speaker_position || "(none)"}`,
    `- audience_filter: ${sceneData.distance?.audience_filter || "(none)"}`,
    "",
    "risk flags:",
    ...prefixList(sceneData.risk_flags || []),
    "",
    "usable form:",
    ...prefixList(sceneData.usable_form || []),
    "",
    "hook candidates:",
    ...prefixList(parts.hooks),
    "",
    "mantra:",
    ...prefixList(parts.mantras),
    "",
    "english / voice bits:",
    ...prefixList(parts.english),
    "",
    "image anchors:",
    ...prefixList(parts.images),
    "",
    "distill anchors:",
    ...prefixList(distill.anchors),
    "",
    "guardrails:",
    ...prefixList(distill.avoid)
  ];
  return lines.join("\n");
}

function controls() {
  return {
    title: $("ll-title").value,
    sourceUrl: $("ll-source-url").value,
    productionSource: $("ll-production-source").value,
    productionTarget: $("ll-production-target").value,
    bpm: $("ll-bpm").value,
    key: $("ll-key").value,
    duration: $("ll-duration").value,
    meter: $("ll-meter").value,
    direction: $("ll-direction").value,
    taste: $("ll-taste").value,
    dialect: $("ll-dialect").value,
    worldview: $("ll-worldview").value,
    distill: $("ll-distill").value,
    form: $("ll-form").value,
    question: $("ll-question").value,
    scenery: $("ll-scenery").value,
    gestureLine: $("ll-gesture-line").value,
    writingSelection: $("ll-keep-hints").checked ? selectedHints() : null,
    voice: $("ll-voice").value,
    heat: $("ll-heat").value,
    weird: $("ll-weird").value
  };
}

function normalizedSourceUrl(value = $("ll-source-url").value) {
  try {
    const url = new URL(String(value || "").trim());
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch (error) {
    return "";
  }
}

function renderSourceLink() {
  const link = $("ll-source-link");
  if (!link) return;
  const url = normalizedSourceUrl();
  const source = productionSourceProfile($("ll-production-source").value);
  link.hidden = !url;
  link.textContent = source.linkLabel;
  if (url) link.href = url;
  else link.removeAttribute("href");
}

function renderProductionContext() {
  const currentControls = controls();
  const source = productionSourceProfile(currentControls.productionSource);
  $("ll-production-route-label").textContent = productionRouteLabel(currentControls);
  $("ll-source-url-label").textContent = source.urlLabel;
  $("ll-source-url").placeholder = currentControls.productionSource === "bandlab"
    ? "https://www.bandlab.com/..."
    : "Dropbox / Drive / 制作元URL";
  renderSourceLink();
}

function buildAiHandoffPacket() {
  const currentControls = controls();
  const currentLyric = state.editing
    ? $("ll-view-final").value.trim()
    : (state.result?.final || state.result?.draft || "").trim();
  const scene = state.result?.scene || null;
  const direction = directionProfile(currentControls.direction).label;
  const taste = tasteProfile(currentControls.taste).label;
  const worldview = worldviewProfile(currentControls.worldview).label;
  const gesture = currentControls.form === "gesture";
  const hitotobiRule = currentControls.direction === "hitotobi"
    ? "ヒトトビは必要な場合だけ残してよい。"
    : "ヒトトビを末尾や共通句として足さない。";

  return [
    "Lyric Labから、1曲だけを磨きます。",
    gesture && !currentLyric
      ? "書きかけの断片から、声に出して読める短い詩を一篇書いてください。"
      : "ゼロから別作品にせず、現在の核と強い行を残して編集してください。",
    "特定の既存アーティストの歌詞や言い回しは模倣しないでください。",
    "沖縄を観光記号や政治スローガンにせず、生活者の距離から扱ってください。",
    ...(gesture ? [
      "基本の型　問い → 景色 → しぐさ",
      "問いは声の内側に置く。場所に残る変化を一つ拾い、体が先に動いた瞬間か、口をついたひと言で切る。",
      "声は力を抜いて、内側の思考は遠くまで。言い直しや間を消さず、結論を説明しない。英語は響くときだけ。",
      "書かれていない体験は本人の実話として補わない。新しく想像した部分は歌詞の外で区別する。",
      `問い（歌詞に書かずに持っておく）　${currentControls.question.trim() || "未定"}`,
      `景色・手触り　${currentControls.scenery.trim() || "未定"}`,
      `しぐさ・ひと言　${currentControls.gestureLine.trim() || "未定"}`,
      ...(currentControls.writingSelection ? [
        "本人が選んだヒント。問いと景色を重ね、本人の言葉を優先する。出典の記号は詩に入れない。",
        currentControls.writingSelection.question,
        currentControls.writingSelection.scenery,
      ].filter(Boolean) : []),
    ] : [hitotobiRule]),
    "",
    ...(gesture ? [
      "まず詩として読める一案を。韻は口に馴染むところに少しだけ。サビは要るときだけ。",
      "次に、しぐさの前で一拍空ける案と、言いかけて切る案を、最後の二行で試す。",
    ] : [
      "返答:",
      "1. 残す行 / 弱い行",
      "2. 本文内の違う言葉から、二音以上が響く内韻と行末の候補を出す。読みと重なる母音を添える。",
      "同じ二行を、後ろに溜める案と次の頭を食う案で。息を空ける拍も書き、自分でラップして選べる形にする。",
      "Hook別案を3つ。",
      "3. 説明を減らした磨き案の全文",
      "4. 次に本人へ聞く質問を1つ",
    ]),
    "",
    "project:",
    `title: ${$("ll-title").value.trim() || state.result?.title || "Untitled"}`,
    `direction: ${direction}`,
    `taste_axis: ${taste}`,
    `worldview: ${worldview}`,
    `dialect: ${currentControls.dialect}`,
    `voice: ${currentControls.voice}`,
    `heat: ${currentControls.heat}`,
    `weird: ${currentControls.weird}`,
    ...productionMetadataLines(currentControls),
    "",
    "seed_notes:",
    $("ll-seed").value.trim() || "none",
    "",
    "distilled_worldview:",
    currentControls.distill.trim() || "none",
    "",
    "scene_metadata:",
    scene ? JSON.stringify(scene, null, 2) : "none",
    "",
    "current_lyric:",
    currentLyric || "none",
    "",
    "本人の追記（結論にまとめず、引っかかりや余白も残す）:",
    ...(state.result?.notes || []).map(note => note.quote ? `「${note.quote}」\n${note.text}` : note.text),
    "",
    "選んだ譜割り:",
    flowSheet(state.working) || "未定",
    "",
    "声と音のメモ:",
    state.result?.soundNote || "未定"
  ].join("\n");
}

const NOTEBOOK_KEY = "music-stack.lyric-lab.notebook.v2";
const UNREADABLE_KEY = NOTEBOOK_KEY + ".unreadable";
let lastNotebook;
const NB = LyricNotebook;
state.flowEdits = {};
state.flowAt = null;
Object.assign(state, { pending: {}, bases: {}, conflicts: {}, working: null, dirty: false, editing: false, busy: false, storageFailed: false, otherTab: false,
  // token は、つながったことのある同期キー。欄に打っただけの物は入れない。
  token: "", backupAt: "",
  // The screen: shelf 一覧／write 書く・直す／read 1篇／sing 歌う／more その他／listen 感想メモ
  view: "", tops: {}, noteOpen: false, singMode: "song", wanted: "",
  // The open work: where its unfinished writing is stored, and which version it started from.
  draft: null, clean: "", openedAt: null, base: null,
  // v485's single draft while it cannot be moved, and a notebook that could not be read in full.
  // slotKey と slotSource は、その書きかけを移した先と、移した時の中身。
  slot: null, slotKey: "", slotSource: "", rescue: null });
const fieldNames = { productionSource: "production-source", productionTarget: "production-target", gestureLine: "gesture-line" };
const defaults = { productionSource: "notes", productionTarget: "ace-step", meter: "4/4", direction: "hitotobi", taste: "era-rap", dialect: "none", worldview: "gap", form: "full", voice: "collective", heat: "58", weird: "64" };
const uid = () => `draft-${crypto.randomUUID()}`;
function nowFor(item) {
  return new Date(Math.max(Date.now(), (Date.parse(item?.updatedAt) || 0) + 1)).toISOString();
}
// 押した所から見える知らせ。stay は、本人が読むまで消さない物（残せなかった、別の画面とぶつかった）。
let statusTimer;
function status(message, stay = false) {
  clearTimeout(statusTimer);
  state.statusStays = stay;
  $("ll-status").textContent = message;
  $("ll-status-close").hidden = !stay;
  if (message && !stay) statusTimer = setTimeout(() => status(""), 2600 + 70 * message.length);
}
// 押したボタン自身も、短く返事をする。
function said(button, text) {
  const label = button?.firstElementChild ?? button;
  if (!label) return;
  label.dataset.label ||= label.textContent;
  label.textContent = text;
  setTimeout(() => { label.textContent = label.dataset.label; }, 2200);
}
function syncTokenValue() { return state.token; }
function syncHeaders(key = state.token) { return { "Content-Type": "application/json", "X-Lyric-Lab-Token": key }; }
// 日本語や空白の入った言葉は、通信の見出しに入れられない。送ると「電波がない」ときと同じ失敗になる。
const usableKey = key => /^[\x21-\x7e]+$/.test(key);
// 書きかけは DraftStore が作品ごとに持つ。ここでは開いている1篇の「いまの入力」をまとめる。
function fields() {
  return { title: $("ll-title").value, text: $("ll-view-final").value, note: $("ll-note").value, noteLine: $("ll-note-line").value,
    sound: $("ll-sound-note").value, listeningKind: $("ll-listen-kind").value, audio: $("ll-audio-url").value, seed: $("ll-seed").value,
    settings: controls(), flowEdits: state.flowEdits, singingDraft: Singing.editing(state.working.id) };
}
function cleanFields(text = $("ll-view-final").value) { return JSON.stringify({ ...fields(), text, flowEdits: {}, singingDraft: null }); }
function workspace() {
  return { item: state.working, openedAt: state.openedAt, base: state.base, dirty: true, editing: state.editing, flowAt: state.flowAt, ...fields() };
}
const versionOf = item => item?.updatedAt ?? null;
function unsafe() { return state.storageFailed || DraftStore.unsaved > 0; }
function storageWarning() { status("この端末に残せませんでした。画面を閉じないで、バックアップを取ってください。", true); }
const OTHER_TAB = "別の画面に、この詩の新しい形があります。「こちらを別の詩として残す」で両方残せます。";

// Typing stores only this work's own entry; the notebook is not read or rewritten.
function saveDraft() {
  if (!state.working) return true;
  state.dirty = JSON.stringify(fields()) !== state.clean;
  if (!state.dirty) { dropDraft(); return true; }
  const draft = workspace(), body = JSON.stringify(draft);
  if (state.draft?.body === body && !state.draft.failed) return true;
  const last = state.draft;
  const written = DraftStore.put(draft, last);
  state.draft = { ...written, body };
  if (written.failed) { storageWarning(); return false; }
  if (written.key !== (last?.key ?? DraftStore.PREFIX + state.working.id)) status("別の画面でも同じ詩を書いています。こちらは別の書きかけとして残しています。", true);
  releaseSlot(last?.key);
  return true;
}
function dropDraft() {
  const last = state.draft;
  state.draft = null;
  DraftStore.drop(last);
  releaseSlot(last?.key);
}
function draftFor(id) { return DraftStore.list().rows.find(row => row.draft.item.id === id); }

// v485 and earlier kept one draft inside the notebook. Move it out, keeping a copy.
// A v485 tab that is still open keeps writing there, so a new one can arrive at any time.
// over: 開いている書きかけの続きなら、それとも入れかえてよい。
function moveWorkspace(over = false) {
  if (!DraftStore.valid(state.slot) || ownsSlot(state.draft?.key)) return;
  const id = state.slot.item.id, source = JSON.stringify(state.slot);
  if (source !== state.slotSource) state.slotKey = "";
  const moved = DraftStore.moveIn(source,
    { ...state.slot, dirty: true, openedAt: versionOf(state.slot.item), base: state.bases[id] ?? null }, state.slotKey, over ? null : state.draft?.key);
  state.slotKey = moved.key; state.slotSource = source;
  if (moved.moved) state.slot = null;
}
// その書きかけが、いま slot にある物そのものか。前の版のタブがあとから書いた別の物なら false。
function ownsSlot(key) {
  return Boolean(state.slot && key) && key === state.slotKey && JSON.stringify(state.slot) === state.slotSource;
}
function releaseSlot(key) {
  if (!ownsSlot(key)) return;
  try { DraftStore.keepBefore(JSON.stringify(state.slot)); } catch { /* The newer draft is already stored. */ }
  state.slot = null;
  persist();
}

function readNotebook(raw) {
  let saved = null, broken = false;
  try { saved = JSON.parse(raw); } catch { broken = true; }
  const table = value => value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const rows = Array.isArray(saved?.library) ? saved.library : [];
  const library = rows.filter(item => item && typeof item === "object" && typeof item.id === "string");
  return { library, pending: table(saved?.pending), bases: table(saved?.bases), conflicts: table(saved?.conflicts),
    slot: saved?.workspace?.dirty ? saved.workspace : null,
    rescue: broken || !Array.isArray(saved?.library) || library.length !== rows.length ? raw : null };
}
// Another page may have saved since this one last looked. Take its notebook before changing ours.
// Words this page could not store are kept as drafts, never only in the notebook's copy in memory.
function syncNotebook() {
  try {
    const raw = localStorage.getItem(NOTEBOOK_KEY);
    if (raw === lastNotebook) return true;
    lastNotebook = raw;
    if (raw === null) return true;
    const saved = readNotebook(raw);
    if (saved.rescue === null) Object.assign(state, saved);
    else state.rescue = raw;
    return true;
  } catch { return false; }
}
function persist() {
  try {
    syncNotebook();
    if (state.rescue !== null) {
      // 読めない部分があるデータは、書きかえる前に別名で残す。
      const kept = localStorage.getItem(UNREADABLE_KEY);
      if (kept !== state.rescue) localStorage.setItem(kept === null ? UNREADABLE_KEY : `${UNREADABLE_KEY}.${Date.now()}`, state.rescue);
      state.rescue = null;
    }
    moveWorkspace();
    const data = JSON.stringify({ library: state.library, pending: state.pending, bases: state.bases, conflicts: state.conflicts, workspace: state.slot });
    if (data !== lastNotebook) localStorage.setItem(NOTEBOOK_KEY, data);
    lastNotebook = data;
    state.storageFailed = false;
    DraftStore.retry(state.draft?.key, state.slotKey);
    return true;
  } catch (error) {
    state.storageFailed = true;
    storageWarning();
    renderSaved();
    return false;
  }
}
function restoreNotebook() {
  const unreadable = "端末に残した詩を読み込めない所がありました。元のデータは消さずに残しています。バックアップがあれば読み込んでください。";
  try {
    state.token = (localStorage.getItem(SYNC_TOKEN_KEY) || "").trim();
    $("ll-sync-token-main").value = state.token;
    const raw = localStorage.getItem(NOTEBOOK_KEY);
    lastNotebook = raw;
    if (raw !== null) {
      Object.assign(state, readNotebook(raw));
      if (state.rescue !== null) status(unreadable, true);
      moveWorkspace();
    } else {
      const legacy = JSON.parse(localStorage.getItem(LIBRARY_KEY) || "[]");
      state.library = Array.isArray(legacy) ? legacy.filter(item => item && typeof item.id === "string") : [];
      // A legacy library is an unverified local copy, never a bulk upload queue.
      for (const item of state.library) state.bases[item.id] = item.updatedAt;
      const source = localStorage.getItem(STORAGE_KEY);
      const old = JSON.parse(source || "null");
      if (old && (old.seed || old.result) && !old.currentId) {
        const item = { id: uid(), title: old.title || "無題", seed: old.seed || "", settings: old, result: old.result || { final: old.seed || "" } };
        DraftStore.moveIn(source, { item, openedAt: null, base: null, editing: true, dirty: true, title: old.title || "", text: NB.body(item), seed: item.seed, settings: old });
      }
    }
  } catch (error) { status(unreadable, true); }
  const lost = DraftStore.list().unreadable;
  if (lost) status(`読み込めない書きかけが${lost}件あります。消さずに残しています。`, true);
}
function renderSaved() {
  const id = state.working?.id, kept = state.library.some(i => i.id === id);
  let label = "";
  if (!state.working) label = "";
  else if (state.otherTab) label = "別の画面に新しい形があります";
  else if (unsafe()) label = "残せていません・閉じないでください";
  else if (state.dirty) label = "この端末に残っています（書きかけ）";
  else if (!kept) label = "打つと、自動で残ります";
  else if (!syncTokenValue()) label = "この端末に残っています";
  else label = state.pending[id] ? "まだ送っていません" : "残っています";
  $("ll-saved-state").textContent = label;
  $("ll-saved-state").dataset.kind = state.otherTab || unsafe() ? "warn" : "";
  $("ll-conflict").hidden = !state.otherTab && !state.conflicts[id];
  $("ll-conflict-text").textContent = (state.otherTab ? "別の画面で、この詩の新しい形が残されています。" : "ほかの端末で、この詩の新しい形が残されています。")
    + "ここで書いた物は消えていません。別の詩にすると、両方を残せます。";
  $("ll-discard-draft").hidden = !state.dirty;
  $("ll-cancel-edit").hidden = !textChanged();
  $("ll-cancel-edit").textContent = kept ? "元に戻す" : "この書きかけを消す";
  $("ll-open-note").dataset.on = $("ll-note").value.trim() ? "1" : "";
}
function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(+date) ? "" : new Intl.DateTimeFormat("ja-JP", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
}
const firstLine = text => String(text || "").split(/\r?\n/).find(line => line.trim())?.trim().slice(0, 80) || "";
// 一覧に出す言葉。「（1番）」のような見出しは飛ばす。
const firstWords = text => String(text || "").split(/\r?\n/).filter(line => !NB.heading(line)).map(firstLine).find(Boolean) || firstLine(text);
const isMemo = item => Boolean(item.result?.listeningRoute);
// 一覧から片づけた詩。消さず、印だけを settings に残すので、ほかの端末にも届く。確かめが要る間は一覧に出す。
const isAway = item => Boolean(item.settings?.putAway) && !state.conflicts[item.id];
function dayLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(+date)) return "";
  const year = date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" };
  return new Intl.DateTimeFormat("ja-JP", { ...year, month: "short", day: "numeric" }).format(date);
}
function row(title, line, side, open) {
  const button = node("button", null, "ll-row");
  button.type = "button"; button.onclick = open;
  const name = node("span", title, "ll-row-title"), text = node("span", null, "ll-row-text");
  text.append(name);
  if (line) text.append(node("span", line, "ll-row-line"));
  button.append(text);
  const about = node("span", null, "ll-row-side");
  about.append(...[side].flat().filter(Boolean).map(words => node("span", words)));
  if (about.children.length) button.append(about);
  return { button, name };
}
function draftButton({ key, draft }) {
  const { scenery, gestureLine, question } = draft.settings || {};
  const words = [draft.note, draft.text, scenery, gestureLine, question, draft.sound, draft.seed].map(firstWords).filter(Boolean);
  const title = firstLine(draft.title) || words[0] || "無題";
  const { button } = row(title, words.find(text => text !== title), "続き", () => resumeWorkspace(key));
  button.className += " ll-resume";
  button.setAttribute("aria-label", `「${title}」の続きを書く`);
  return button;
}
function renderDrafts(drafts) {
  $("ll-drafts").replaceChildren(...drafts.map(draftButton));
  $("ll-drafts-block").hidden = !drafts.length;
  $("ll-drafts-where").textContent = unsafe() ? "" : "この端末だけに残っています。" + (syncTokenValue() ? "「できた」を押すと、ほかの端末でも読めます。" : "");
}
function poemRow(item, writing) {
  const memo = isMemo(item), notes = item.result?.notes || [];
  const line = memo ? firstLine(notes.at(-1)?.text) : firstWords(NB.body(item));
  const untitled = !item.title || item.title === "無題";
  const { button, name } = row(untitled ? line || "無題" : item.title, untitled ? "" : line,
    [dayLabel(item.updatedAt), state.conflicts[item.id] ? "要確認" : writing.has(item.id) ? "書きかけ" : state.librarySearch && isAway(item) ? "片づけた" : notes.length && !memo ? `ひとこと${notes.length}` : ""],
    () => loadDraftFromLibrary(item.id));
  Singing.addBadge(name, item);
  button.dataset.work = item.id;
  return button;
}
function renderLibrary() {
  if (state.working) showPattern();
  const drafts = DraftStore.list().rows, writing = new Set(drafts.map(d => d.draft.item.id));
  renderDrafts(drafts);
  // 一覧は詩だけ。聴いた感想は「音楽を聴いた感想メモ」に、片づけた詩は「片づけた詩」に並び、探したときだけここにも出る。
  const poems = state.library.filter(item => !isMemo(item)), q = state.librarySearch.trim().toLowerCase();
  const out = poems.filter(item => !isAway(item)), away = poems.filter(isAway);
  const items = Singing.filterShelf((q ? state.library : out).filter(item => [item.title, NB.body(item), item.seed,
    ...Singing.songs(item).map(song => song.name), ...(item.result?.notes || []).flatMap(n => [n.quote, n.text])].join("\n").toLowerCase().includes(q)));
  $("ll-search").hidden = poems.length < 8 && !q;
  const listed = out.length > 0 || (q !== "" && poems.length > 0);
  $("ll-list-head").hidden = !listed;
  $("ll-library-main-count").textContent = listed ? `${items.length}篇` : "";
  const rows = items.map(item => poemRow(item, writing));
  if (!rows.length && listed) rows.push(node("p", q ? "その言葉は、まだ見つかりません。" : "ここに入る詩は、まだありません。", "ll-help"));
  $("ll-library-main").replaceChildren(...rows);
  $("ll-away").hidden = !away.length || q !== "";
  $("ll-away-count").textContent = `${away.length}篇`;
  $("ll-away-list").replaceChildren(...away.map(item => poemRow(item, writing)));
  const fresh = !poems.length && !drafts.length;
  $("ll-start").hidden = !fresh || q !== "";
  $("ll-find-old").hidden = !fresh || Boolean(syncTokenValue());
  renderListeningQueue();
  renderCloudState();
}
// この端末だけにあって、バックアップの後に書いた詩。
function onlyHere() {
  let saved = "";
  try { saved = localStorage.getItem(BACKUP_KEY) || ""; } catch { /* Nothing was backed up from here. */ }
  return state.library.filter(item => String(item.updatedAt) > saved);
}
// つなぎ方の説明は開いた時だけ。ふだんは、知らせることがある時に1行だけ出す。
function renderCloudState() {
  const token = Boolean(syncTokenValue()), here = onlyHere(), waiting = state.library.filter(item => state.pending[item.id]);
  const poems = items => items.filter(item => !isMemo(item)).length;
  let text = "", send = false, backup = false;
  if (unsafe()) { text = "この端末に残せない言葉があります"; backup = true; }
  else if (token && Object.keys(state.conflicts).length) text = "ほかの端末とぶつかった詩があります。「要確認」の詩を開いてください";
  else if (token && state.cloudStatus === "key") { text = "同期キーが違うようです。下の「ほかの端末とつなぐ」で確かめてください"; backup = here.length > 0; }
  else if (token && waiting.length) { text = `${state.cloudStatus === "error" ? "今はつながりません。" : ""}まだ送っていない${poems(waiting) ? `詩が${poems(waiting)}篇` : "感想メモが"}あります`; send = true; }
  else if (token && state.cloudStatus === "error") text = "今はつながりません。この端末の詩は読めます";
  else if (token && state.busy && !state.library.length) text = "ほかの端末の詩を読んでいます…";
  else if (!token && here.length) { text = `${poems(here) ? `${poems(here)}篇` : "感想メモ"}は、この端末だけにあります`; backup = true; }
  $("ll-sync-row").hidden = !text;
  $("ll-cloud-state-main").textContent = text;
  $("ll-cloud-push-main").hidden = !send; $("ll-cloud-push-main").disabled = state.busy;
  $("ll-keep-copy").hidden = !backup;
  const same = token && $("ll-sync-token-main").value.trim() === state.token;
  $("ll-connect").disabled = state.busy;
  $("ll-connect").textContent = same && state.cloudLoaded ? "最新を読む" : "つないで詩を読む";
  $("ll-listen-open").disabled = state.busy;
  $("ll-copy-token").hidden = $("ll-disconnect").hidden = !token;
  $("ll-connection-help").textContent = token
    ? "ほかの端末を足すときは、「同期キーをコピー」を押し、自分あてのメモやメールで送って、その端末のこの欄に貼ります。"
    : "同期キーは、自分で決める言葉ではありません。前からつないでいる端末で「同期キーをコピー」を押し、自分あてのメモやメールで送って、ここに貼ります。キーが無くても書けます。詩は、上のバックアップでも別の端末へ移せます。";
}
// Suggestions live only in private notebook entries with an explicit hint bank.
// Never mine unrelated poems, listening notes or the clipboard for lines.
function writingHints(field) {
  return unique(state.library.flatMap(item => {
    const values = item.result?.writingHints?.[field];
    return Array.isArray(values) ? values.filter(s => typeof s === "string" && s.trim()) : [];
  }));
}
function drawHint(field) {
  const hints = writingHints(field);
  const out = $("ll-hint-" + field);
  out.textContent = hints.length ? hints[(hints.indexOf(out.textContent) + 1) % hints.length] : "";
  showHintChoice();
  if ($("ll-keep-hints").checked) {
    markDirty();
  }
}
function selectedHints() {
  return { question: $("ll-hint-question").textContent, scenery: $("ll-hint-scenery").textContent };
}
function showHintChoice() {
  const {question, scenery} = selectedHints();
  $("ll-hint-choice").hidden = !question && !scenery;
  $("ll-choice-label").textContent = question && scenery ? "この組み合わせを残す" : "このヒントを残す";
}
function showPattern() {
  const form = $("ll-form").value;
  const basic = form === "gesture";
  $("ll-writing-label").textContent = basic ? "問い → 景色 → しぐさ" : "ほかの型を選んでいます";
  $("ll-gesture").hidden = !basic;
  $("ll-form-help").hidden = basic;
  $("ll-writing").hidden = Boolean(state.working?.result?.listeningRoute);
  for (const field of ["question", "scenery"]) {
    const hints = basic ? writingHints(field) : [];
    $("ll-draw-" + field).hidden = !hints.length;
    const hint = $("ll-hint-" + field);
    if (!$("ll-keep-hints").checked && !hints.includes(hint.textContent)) hint.textContent = "";
  }
  showHintChoice();
}
function resetDraftPreview() {
  state.generated = null;
  state.generatedForId = null;
  $("ll-view-draft").textContent = "";
}
function appendGesture() {
  const text = gestureLines(controls());
  const body = $("ll-view-final");
  const message = $("ll-pattern-status");
  if (!text) {
    message.textContent = "景色かしぐさを一行書くと、本文に足せます。";
    return;
  }
  const existing = body.value.trimEnd();
  if (existing === text || existing.endsWith("\n" + text)) {
    message.textContent = "この言葉は、もう本文の最後にあります。";
    return;
  }
  const gap = !existing || body.value.endsWith("\n\n") ? "" : body.value.endsWith("\n") ? "\n" : "\n\n";
  body.value += gap + text;
  growPage();
  markDirty();
  message.textContent = "本文の最後に足しました。";
}
// 本文の欄は、中身が同じなら触らない。触ると、日本語入力の変換が切れて文字が消えることがある。
function putText(text) {
  const field = $("ll-view-final"), lines = text.replace(/\r\n?/g, "\n");
  if (field.value !== lines) field.value = lines;
  growPage();
}
// 欄は中身に合わせて伸びる（同じ文を見えない所に置いて高さを決める。欄そのものの高さは触らない）。
function growPage() { $("ll-page").dataset.text = $("ll-view-final").value; }
function setFields(item, noteLine = "", typed = false) {
  state.flowAt = null; state.flowEdits = {};
  if (state.generatedForId !== item.id) resetDraftPreview();
  $("ll-title").value = item.title === "無題" ? "" : item.title || "";
  if (!typed) putText(NB.body(item));
  $("ll-source-url").value = item.sourceUrl || "";
  $("ll-seed").value = item.seed || "";
  for (const key of Object.keys(controls())) {
    if (["title", "sourceUrl", "writingSelection"].includes(key)) continue;
    $("ll-" + (fieldNames[key] || key)).value = item.settings?.[key] ?? defaults[key] ?? "";
  }
  $("ll-note").value = "";
  $("ll-listen-kind").value = "note";
  setNoteLines(NB.body(item), noteLine);
  $("ll-writing").open = false;
  $("ll-pattern-status").textContent = "";
  for (const field of ["question", "scenery"]) {
    const hint = item.settings?.writingSelection?.[field];
    $("ll-hint-" + field).textContent = typeof hint === "string" ? hint : "";
  }
  $("ll-keep-hints").checked = Boolean(selectedHints().question || selectedHints().scenery);
  $("ll-sound-note").value = item.result?.soundNote || "";
  $("ll-audio-url").value = item.result?.audioUrl || "";
}
function setNoteLines(body, selected) {
  const select = $("ll-note-line");
  const wholePoem = node("option", "詩全体に");
  wholePoem.value = "";
  select.replaceChildren(wholePoem);
  const lines = new Set(body.split(/\r?\n/).filter(line => line.trim()));
  // A draft annotation may refer to wording that has since been edited.
  if (selected) lines.add(selected);
  for (const line of lines) {
    const option = node("option", line);
    option.value = line;
    select.append(option);
  }
  select.value = selected;
}

function renderNotes(container, notes, listening=false) {
  container.replaceChildren();
  for (const note of notes) {
    const entry = node("article", null, "ll-note-entry");
    if (listening && NB.listeningKind(note) !== "note") {
      const kind = NB.listeningKind(note);
      const label = node("span", NB.listeningKinds[kind] + (note.checkedAt ? " · 確かめた" : ""), "ll-note-kind");
      if (!note.checkedAt) label.dataset.kind = kind;
      entry.append(label);
      if (note.id && NB.actionable(note)) {
        const check = node("button", note.checkedAt ? "もう一度聴き直す" : "聴き直して、確かめた", "ll-note-check");
        check.type = "button";
        check.onclick = () => markListeningCheck(note.id);
        entry.append(check);
      }
    }
    if (note.quote) entry.append(node("blockquote", note.quote));
    entry.append(node("p", note.text));
    entry.append(note.createdAt ? node("time", dateLabel(note.createdAt)) : node("small", "書きかけ"));
    container.append(entry);
  }
}

const listeningExamples = {
  namima: "指を離したあとの間が好き。返事の二音目はもう少し遠くに。",
  chill: "ピアノの余韻はこのまま。低音が入るところでもう少し間がほしい。",
  "drum-floor": "キックの芯を残して、細かいハットを少し引きたい。",
  "hazama-fm": "次の場面に移る前の静けさが好き。低音が急に大きくなる。",
  "strudel-workbench": "同じリフのまま、つまみを少し動かしたときの揺れがいい。",
  "core-rig": "音数を減らしたらベースの動きが聴こえた。この余白は残したい。",
  practice: "片手の練習から両手に戻るときに一拍ほしい。",
  desk: "次に試す曲と、確認したい場所を一緒に見たい。",
  "lyric-lab": "二行目の最後、息継ぎを半拍早くしたい。"
};
function listeningExample(value) {
  if ($("ll-listen-kind").value === "playback") return "端末・操作・起きたこと。例　iPhoneで画面を戻した後、再生を押しても音が出ない。";
  const link = listeningLink(value);
  if (!link) return "耳に残った音や、もう一度試したいこと。";
  if (link.tool === "band-room") {
    const url = new URL(value);
    if (url.hash === "#br-acid-live" || url.searchParams.get("mix") === "dub") return "キックとベースはこのまま。声のエコーを次の小節まで回してほしい。";
    if (url.searchParams.get("mix") === "blend") return "声の近さはこのまま。ギターの余韻が声と一緒に消える感じに。";
    return {original:"声とギターが同じ部屋で響いている。この余韻を残したい。",
      synth:"原音に比べてギターの音が短い。ドラムが戻る瞬間は良い。",
      stems:"サビの一拍目、ベースはそのまま。スネアの返しを少し前へ。"}[url.searchParams.get("mode")];
  }
  return listeningExamples[link.tool] || "耳に残った音や、もう一度試したいこと。";
}
function listeningOptions() { return Array.from($("ll-listen-route").options || []); }
// Only catalog entries and strictly reconstructed bookmarks can be replayed
// or copied. Never trust a URL from an imported backup or a location parameter.
function listeningLink(value) {
  if (typeof value !== "string") return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  const track = NB.bandBookmark(url.searchParams);
  if (track?.value === value) return track;
  const options = listeningOptions();
  const orbit = url.searchParams.get("view") === "orbit";
  if (orbit) url.searchParams.delete("view");
  const entry = options.find(o => o.value === url.href && !o.dataset.temporary);
  if (entry && (!orbit || entry.dataset.tool === "namima")) {
    if (orbit) url.searchParams.set("view","orbit");
    if (url.href !== value) return null;
    return {value,tool:entry.dataset.tool,label:entry.textContent + (orbit ? " · 光の軌道" : "")};
  }
  return null;
}
function chosenListeningLink() {
  const option = $("ll-listen-route").selectedOptions?.[0];
  if (!option) return null;
  const url = new URL(option.value);
  if (option.dataset.tool === "namima" && $("ll-listen-view").value === "orbit") url.searchParams.set("view","orbit");
  return listeningLink(url.href);
}
function refreshListeningChoice() {
  const link = chosenListeningLink();
  if (!link) return;
  $("ll-listen-view-field").hidden = link.tool !== "namima";
  const selection = $("ll-listen-selection");
  selection.hidden = link.tool !== "band-room";
  selection.textContent = selection.hidden ? "" : link.label;
  $("ll-listen-try").href = link.value;
  $("ll-listen-guide").textContent = link.tool === "namima"
    ? "景色と映像を記録します。弾いた音やそのときの響きは、言葉で残せます。"
    : link.tool === "band-room" ? "曲と聴き方を記録します。Band Roomで比較位置を固定してから来ると、その位置に戻れます。つまみや演奏の工夫は言葉で残せます。"
    : "この画面に戻れるメモです。曲の途中の場所や設定も一緒に書いておくと、あとで試せます。";
}
async function markListeningCheck(id) {
  if (state.busy || !state.working?.result?.listeningRoute) return;
  const item = NB.clone(state.working);
  const note = item.result.notes.find(n => n.id === id);
  if (!NB.actionable(note)) return;
  if (note.checkedAt) delete note.checkedAt;
  else note.checkedAt = new Date().toISOString();
  await commitItem(item, note.checkedAt ? "確かめた印を付けました" : "「聴き直す」に戻しました");
}
function listeningReport() {
  return NB.listeningQueue(state.library).flatMap(({item}) => {
    const link = listeningLink(item.result.listeningRoute);
    if (!link) return [];
    const notes = item.result.notes.filter(n => NB.waiting(n) || NB.listeningKind(n) === "keep");
    return [[link.label,link.value,...notes.map(n => `【${NB.listeningKinds[NB.listeningKind(n)]}】${n.text}`)].join("\n")];
  }).join("\n\n");
}
function renderListeningQueue() {
  const waiting = NB.listeningQueue(state.library);
  const count = waiting.reduce((sum,row) => sum+row.notes.length,0);
  const all = NB.listeningQueue(state.library,false);
  $("ll-listen-count").textContent = count ? `聴き直す ${count}件` : "";
  $("ll-revisit").hidden = !all.length;
  const showAll = $("ll-listen-filter").value === "all";
  $("ll-revisit-title").textContent = showAll ? "これまでの感想" : "聴き直す";
  const queue = $("ll-listen-queue"); queue.replaceChildren();
  if (!showAll && !count) queue.append(node("p","いまは調整待ちの項目がありません。"));
  for (const {item,notes} of showAll ? all : waiting) {
    const row = node("div",null,"ll-queue-row"), last = notes.at(-1);
    const link = listeningLink(item.result.listeningRoute);
    const button = node("button",link?.label || item.title);
    button.type = "button"; button.onclick = () => loadDraftFromLibrary(item.id);
    button.append(node("small",`${NB.listeningKinds[NB.listeningKind(last)]} · ${last.text.slice(0,80)}${notes.length > 1 ? "　ほか"+(notes.length-1)+"件" : ""}`));
    row.append(button);
    if (link) {
      const play = node("a","開く ↗"); play.href = link.value; play.target = "_blank"; play.rel="noopener noreferrer";
      play.setAttribute("aria-label", link.label + "を聴き直す"); row.append(play);
    }
    queue.append(row);
  }
  const report = $("ll-listen-report");
  report.hidden = !waiting.some(({item}) => listeningLink(item.result.listeningRoute));
  $("ll-report-text").value = report.open ? listeningReport() : "";
}

function renderListeningNote(item) {
  const listening = Boolean(item.result?.listeningRoute);
  $("ll-listen-actions").hidden = !listening;
  $("ll-poem").hidden = listening && !NB.body(item);
  $("ll-note-line-field").hidden = listening;
  $("ll-listen-kind-field").hidden = !listening;
  $("ll-close-note").hidden = listening;
  $("ll-listen-copy-fallback").hidden = true;
  $("ll-notes-heading").textContent = listening ? "聴いて気づいたこと" : "ひとこと";
  $("ll-note-heading").textContent = listening ? "聴いて気づいたこと" : "ひとこと";
  $("ll-note").placeholder = listening ? listeningExample(item.result.listeningRoute) : "言い直し、引っかかった所、浮かんだ音";
  if (listening) {
    const link = listeningLink(item.result.listeningRoute);
    const url = link?.value;
    $("ll-listen-replay").textContent = link?.tool === "namima" ? "同じ景色を開く ↗" : "聴き直す ↗";
    $("ll-listen-replay").hidden = !url;
    if (url) $("ll-listen-replay").href = url;
    else $("ll-listen-replay").removeAttribute("href");
    $("ll-copy-listening").disabled = !url || !item.result.notes?.length;
  }
}
function openListeningNote() {
  syncNotebook();
  const link = chosenListeningLink();
  if (!link || state.busy) return;
  const route = link.value;
  const existing = state.library.find(item => item.result?.listeningRoute === route);
  if (existing) return loadDraftFromLibrary(existing.id);
  const unfinished = DraftStore.list().rows.find(row => row.draft.item.result?.listeningRoute === route);
  if (unfinished) return resumeWorkspace(unfinished.key);
  leaveWork();
  openItem({ id: uid(), title: link.label, seed: "", sourceUrl: route, settings: {}, result: { listeningRoute: route, notes: [] } });
  renderWork(); showWork();
  $("ll-note").focus({ preventScroll: true });
}
function selectListeningRoute() {
  if (state.working) openShelf();
  $("listen-notes").open = true;
  const query = new URLSearchParams(location.search);
  const preferred = query.get("listen");
  const tool = query.get("tool");
  const options = listeningOptions();
  let option = options.find(o => o.dataset.path === preferred);
  if (preferred === "water" && query.has("scene")) {
    option = options.find(o => o.dataset.tool === "namima" && new URL(o.value).searchParams.get("scene") === query.get("scene")) || option;
  } else if (tool === "chill" && query.get("page") === "radio") {
    option = options.find(o => o.dataset.tool === tool && new URL(o.value).pathname.endsWith("/")) || option;
  } else if (tool === "band-room") {
    const track = NB.bandBookmark(query);
    if (track) {
      option = options.find(o => o.value === track.value);
      if (!option) {
        option = node("option",track.label); option.value = track.value;
        option.dataset.tool = track.tool; option.dataset.temporary = "1";
        $("ll-listen-route").append(option);
      }
    }
  } else if (tool) option = options.find(o => o.dataset.tool === tool) || option;
  if (option) option.selected = true;
  $("ll-listen-view").value = option?.dataset.tool === "namima" && query.get("view") === "orbit" ? "orbit" : "water";
  refreshListeningChoice();
  showView("listen");
  address("#listen-notes", 0, "listen");
}

const canSing = item => Boolean(NB.body(item).trim()) && !isMemo(item);
function renderWork() {
  const item = state.working; if (!item) return;
  state.currentId = item.id; state.result = item.result;
  state.reroll = Number(item.reroll || 0);
  const untitled = !item.title || item.title === "無題";
  for (const id of ["ll-work-title", "ll-more-title"]) { $(id).textContent = item.title || "無題"; $(id).className = untitled ? "ll-untitled" : ""; }
  $("ll-sing-title").textContent = `${item.title || "無題"}を歌う`;
  $("ll-poem").textContent = NB.body(item) || "（本文はまだありません）";
  $("ll-edit-heading").textContent = state.library.some(i => i.id === item.id) ? "詩を直す" : "詩を書く";
  $("ll-open-singing").hidden = !canSing(item);
  showPattern();
  const notes = item.result?.notes || [];
  const pending = $("ll-note").value.trim();
  const references = pending ? [...notes, { text: pending, quote: $("ll-note-line").value }] : notes;
  $("ll-edit-notes").hidden = references.length === 0;
  renderNotes($("ll-edit-note-list"), references);
  renderNotes($("ll-notes-list"), notes, isMemo(item));
  $("ll-notes").hidden = !notes.length;
  $("ll-away-note").hidden = !isAway(item); $("ll-put-away").hidden = isAway(item);
  renderHistory(item);
  const audioUrl = normalizedSourceUrl(item.result?.audioUrl);
  $("ll-audio-link").hidden = !audioUrl; $("ll-audio-link").href = audioUrl || "#";
  renderFlow(item); Singing.render(item); renderListeningNote(item); renderProductionContext(); renderProductionPreview(); renderSaved();
}
// 前の形：新しい順。いちばん下が、最初に書いた形。
function renderHistory(item) {
  const body = NB.body(item);
  // 一度も直していない古い詩には original の記録がない。そのときは、残っている下書きが最初の形。
  const original = item.result?.original ?? { text: item.result?.draft, createdAt: item.createdAt };
  const forms = (item.result?.revisions || []).map(v => ({ text: v.text, label: dateLabel(v.createdAt) }));
  if (original.text && original.text !== body && !forms.some(form => form.text === original.text)) forms.unshift({ text: original.text, label: dateLabel(original.createdAt) });
  if (forms[0]?.text === original.text && forms.length) forms[0].label = ["いちばん最初の形", forms[0].label].filter(Boolean).join("　");
  const list = $("ll-history-list"); list.replaceChildren();
  $("ll-history-label").textContent = forms.length ? `${forms.length}つ残っています` : "まだありません";
  if (!forms.length) list.append(node("p", "まだ直していません。「直す」で書きかえると、前の形がここに並びます。", "ll-help"));
  forms.reverse().forEach((form, i) => {
    const detail = node("details"), back = node("button", "この形に戻す");
    detail.open = i === 0;
    back.type = "button"; back.onclick = () => restoreForm(form.text);
    back.hidden = form.text === body;
    detail.append(node("summary", form.label), back, node("pre", form.text));
    list.append(detail);
  });
}

// 1つの画面には、その場で要る物だけを出す。
function showView(view) {
  if (state.view !== view) {
    state.tops[state.view] = window.scrollY || 0;
    if (state.view && !(state.statusStays && (unsafe() || state.otherTab))) status("");
  }
  state.view = view;
  $("ll-app").dataset.view = view;
  const only = (id, ...views) => { $(id).hidden = !views.includes(view); };
  only("ll-home", "shelf"); only("ll-intro", "shelf");
  $("ll-back").hidden = view === "shelf";
  $("ll-back").textContent = view === "sing" || view === "more" ? "← 詩へ" : "← 一覧";
  only("ll-editor", "shelf", "write"); only("ll-edit-head", "write"); only("ll-edit-more", "write"); only("ll-save-final", "write");
  only("ll-shelf", "shelf", "listen");
  only("ll-work", "read", "sing", "more"); only("ll-reading", "read"); only("ll-singing", "sing"); only("ll-more", "more");
  if (view === "sing") Singing.setMode(state.singMode);
  else { Singing.pause(); stopFlowPreview(); }
  showFoot();
}
// 親指の届く所には、次に押す物だけを置く。
function showFoot() {
  const reading = state.view === "read", memo = Boolean(state.working && isMemo(state.working));
  $("ll-open-more").hidden = !reading || memo;
  $("ll-actions").hidden = !reading || memo || state.noteOpen;
  $("ll-note-form").hidden = !reading || !(memo || state.noteOpen);
  $("ll-player").hidden = state.view !== "sing" || state.singMode !== "song";
  $("ll-flow-dock").hidden = state.view !== "sing" || state.singMode !== "beat";
}
// top: where to show the page. null keeps the lines that are in front of the reader.
function showWork(view = state.editing ? "write" : "read", { top = 0 } = {}) {
  const from = state.view;
  showView(view);
  address(`#work=${encodeURIComponent(state.working.id)}`, view === "sing" || view === "more" ? 2 : 1, view);
  if (top !== null) window.scrollTo({ top });
  if (from === view) return;
  // 押した物が見えなくなっても、読み上げとキーボードは今の場所から続く。
  const place = { sing: "ll-sing-title", more: "ll-more-title", read: { sing: "ll-open-singing", more: "ll-open-more" }[from] || "ll-work-title" }[view];
  if (place) $(place).focus({ preventScroll: true });
  if (from === "sing") void keepTempo();
}
function openNote() {
  state.noteOpen = true; showFoot();
  $("ll-note").focus({ preventScroll: true });
}
// 閉じても、打った言葉は書きかけとして残る。
function closeNote() {
  state.noteOpen = false; showFoot(); renderSaved();
  $("ll-open-note").focus({ preventScroll: true });
}
function openConnection() {
  $("ll-cloud-settings-main").open = true;
  if (state.view === "shelf" && !state.working) $("ll-cloud-settings-main").scrollIntoView({ block: "start" });
}

// 戻る操作で、詩の中の「歌う」「その他」→ 詩 → 一覧 → 前のページ、と一段ずつ戻る。
const shelfAddress = hash => !hash.startsWith("#work=") && hash !== "#listen-notes";
let landing = null; // ブラウザが戻り終わるのを待つ間の、本当の行き先
function address(hash, depth, view) {
  if (landing) { landing.to = [hash, depth, view]; return; }
  const here = Number(history.state?.depth) || 0, set = { depth, view };
  // 一覧の住所は書きかえない（Band Roomから来た #band-room=… をそのまま残す）。
  const url = hash === "#shelf" && shelfAddress(location.hash) ? undefined : hash;
  if (depth < here) {
    const waiting = landing = { to: [hash, depth, view] };
    history.go(depth - here);
    setTimeout(() => {
      if (landing !== waiting) return;
      landing = null;
      history.replaceState(set, "", hash);
    }, 800);
    return;
  }
  for (let d = here + 1; d < depth; d += 1) history.pushState({ depth: d, view: "read" }, "", hash);
  if (depth > here) history.pushState(set, "", url); else history.replaceState(set, "", url);
}
function followAddress() {
  if (landing) { const { to } = landing; landing = null; address(...to); return; }
  const hash = location.hash, view = history.state?.view;
  if (hash.startsWith("#work=")) {
    const id = decodeURIComponent(hash.slice(6));
    if (state.working?.id !== id) { if (!loadDraftFromLibrary(id, view)) openShelf(); }
    else if (!state.editing && (view || "read") !== state.view) showWork(view || "read", { top: state.tops[view || "read"] || 0 });
  } else if (hash === "#listen-notes") { if (state.view !== "listen") selectListeningRoute(); }
  else if (state.view !== "shelf") openShelf();
}
function stepBack() {
  if (state.view === "sing" || state.view === "more") showWork("read", { top: state.tops.read || 0 });
  else openShelf();
}

// Leaving a work never asks and never discards: its draft stays under its own name.
function leaveWork() {
  if (!state.working) return;
  // 変換の途中なら先に確定させ、その文字まで残してから離れる。
  document.activeElement?.blur?.();
  stopFlowPreview();
  const wrote = [$("ll-title"), $("ll-view-final"), $("ll-note"), $("ll-sound-note"), $("ll-audio-url"), $("ll-seed"), $("ll-question"), $("ll-scenery"), $("ll-gesture-line"), $("ll-distill"), $("ll-link-url")];
  // 何も書かなかった新しい1篇は、書きかけの一覧に出さない。
  if (!state.library.some(i => i.id === state.working.id) && !wrote.some(el => el.value.trim()) && !state.working.result?.notes?.length) { state.clean = JSON.stringify(fields()); }
  saveDraft();
  state.working = null; state.draft = null;
  state.dirty = false; state.editing = false; state.otherTab = false; state.noteOpen = false;
}
// Show a work with nothing typed into it, and remember which version this is.
// typed: 本文の欄にもう文字がある（最初の画面で打ち始めた）。欄には触らない。
function openItem(item, typed = false) {
  const saved = state.library.some(i => i.id === item.id);
  state.working = NB.clone(item); state.wanted = "";
  state.dirty = false; state.editing = false; state.otherTab = false; state.noteOpen = false; state.draft = null;
  state.openedAt = saved ? versionOf(item) : null;
  state.base = saved && !state.pending[item.id] ? versionOf(item) : state.bases[item.id] ?? null;
  setFields(state.working, "", typed);
  state.clean = typed ? cleanFields("") : cleanFields();
}
// A newer version of the open work arrived while nobody was writing in it.
function refreshItem(item) {
  const { editing, noteOpen } = state;
  openItem(item);
  Object.assign(state, { editing, noteOpen });
  renderWork(); showFoot();
}
function openShelf() {
  const left = state.working?.id;
  leaveWork();
  Singing.close(); Singing.restore(null);
  state.wanted = "";
  putText(""); $("ll-title").value = "";
  syncNotebook(); moveWorkspace(); renderLibrary(); renderSaved(); showView("shelf");
  address("#shelf", 0, "shelf");
  window.scrollTo({ top: state.tops.shelf || 0 });
  const row = left && $("ll-library-main").children.find?.(el => el.dataset.work === left);
  (row || $("ll-shelf-title")).focus({ preventScroll: true });
}
function loadDraftFromLibrary(id, view) {
  syncNotebook();
  const unfinished = draftFor(id);
  if (!unfinished && !state.library.some(i => i.id === id)) { state.wanted = id; return false; }
  leaveWork(); moveWorkspace();
  const still = draftFor(id);
  if (still) { resumeWorkspace(still.key, view); return true; }
  const item = state.library.find(i => i.id === id); if (!item) { openShelf(); return true; }
  openItem(item); renderWork();
  showWork(view === "more" && !isMemo(item) || view === "sing" && canSing(item) ? view : "read");
  return true;
}
// 最初の画面の欄に打ち始めた言葉を、そのまま新しい1篇にする。欄は作り直さず、値にも触らない。
function startNewDraft() {
  if (state.working) { leaveWork(); putText(""); }
  openItem({ id: uid(), title: "無題", seed: "", sourceUrl: "", settings: { form: "gesture", voice: "personal" }, result: { final: "", draft: "", status: "working" } }, true);
  state.editing = true;
  renderWork(); showWork("write", { top: null });
}
// Without a key, continue the newest draft.
function resumeWorkspace(key, view) {
  leaveWork(); syncNotebook(); moveWorkspace();
  const { rows } = DraftStore.list();
  const row = key ? rows.find(r => r.key === key) : rows[0];
  if (!row) return openShelf();
  const saved = NB.clone(row.draft), item = saved.item;
  openItem(item);
  state.openedAt = saved.openedAt ?? null; state.base = saved.base ?? null;
  // A work that never reached the notebook exists only in this draft. It is unfinished even if nothing else was typed.
  const savedOnce = state.openedAt !== null && state.openedAt === versionOf(item);
  if (!savedOnce && (NB.body(item).trim() || item.result?.notes?.length)) state.clean = "";
  state.editing = Boolean(saved.editing);
  Singing.restore(saved.singingDraft);
  setFields({ ...item, sourceUrl: saved.settings?.sourceUrl ?? item.sourceUrl, settings: saved.settings || item.settings }, saved.noteLine || "");
  $("ll-listen-kind").value = NB.listeningKind(saved);
  for (const [id, val] of Object.entries({ "ll-title": saved.title, "ll-note": saved.note, "ll-sound-note": saved.sound, "ll-audio-url": saved.audio, "ll-seed": saved.seed })) $(id).value = val || "";
  putText(saved.text || "");
  state.noteOpen = Boolean(saved.note?.trim());
  state.flowEdits = saved.flowEdits || {}; state.flowAt = Number.isInteger(saved.flowAt) ? saved.flowAt : null;
  state.draft = { key: row.key, raw: row.raw, failed: Boolean(row.failed), body: JSON.stringify(workspace()) };
  saveDraft();
  renderWork();
  showWork(state.editing ? "write" : saved.singingDraft && canSing(item) ? "sing" : view === "sing" && canSing(item) || view === "more" ? view : "read");
}
function markDirty() { saveDraft(); renderSaved(); }
function textChanged() {
  const item = state.working; if (!item) return false;
  return $("ll-title").value !== (item.title === "無題" ? "" : item.title || "") || $("ll-view-final").value !== NB.body(item).replace(/\r\n?/g, "\n");
}
function finishEditing() {
  state.editing = false;
  saveDraft(); renderWork(); showWork("read", { top: null });
}
// 書きかけを本人が捨てる道は2つ。「元に戻す」（題と本文だけ）と、これ（ひとことや設定も全部）。どちらも一度聞く。
function discardDraft() {
  if (!state.working || !window.confirm("書きかけを捨てますか？　残してある本文とひとことは、そのままです。")) return;
  const id = state.working.id;
  dropDraft();
  Singing.restore(null);
  syncNotebook();
  const item = state.library.find(i => i.id === id);
  state.working = null;
  if (!item) return openShelf();
  openItem(item); renderWork(); showFoot(); status("書きかけを捨てました");
}
// Another page saved something. Update what nobody is writing in.
// back: 本人がこの画面へ戻ってきた。前の版のタブで書いた続きを、ここで受け取る。
function lookAgain(back = false) {
  syncNotebook();
  if (back && state.slot) {
    const open = state.draft;
    moveWorkspace(true);
    if (open && open.key === state.slotKey && DraftStore.changed(open)) return resumeWorkspace(open.key, state.view);
  }
  if (!state.working) { renderLibrary(); return; }
  const latest = state.library.find(i => i.id === state.working.id);
  if (latest && !state.dirty && !state.editing && !state.otherTab && versionOf(latest) !== state.openedAt) refreshItem(latest);
  else renderSaved();
}
// Both pages changed this work. Save neither over the other.
function keepBoth() {
  saveDraft();
  state.otherTab = true;
  status(OTHER_TAB, true); renderSaved();
  return false;
}
// ほとんど同時にほかの画面も書いていると、あとの書き込みに消されることがある。少しあとに見て、無ければ入れ直す。
const justSaved = new Map();
function makeSure(item) {
  justSaved.set(item.id, item);
  setTimeout(() => {
    if (justSaved.get(item.id) !== item) return;
    justSaved.delete(item.id);
    syncNotebook();
    const there = state.library.find(i => i.id === item.id);
    if (there && String(there.updatedAt) >= String(item.updatedAt)) return;
    state.library = [item, ...state.library.filter(i => i.id !== item.id)]; state.pending[item.id] = true;
    if (persist() && !state.working) renderLibrary();
  }, 400);
}
// carry: the visible fields and unsent words belong to the work being saved.
// view: the screen to show afterwards. Saving from 歌う or その他 stays there.
async function commitItem(edited, message, { clearNote = false, carry = state.working?.id === edited.id, view } = {}) {
  syncNotebook();
  const opened = state.working, same = opened?.id === edited.id;
  const current = state.library.find(i => i.id === edited.id);
  const before = { library: state.library, pending: { ...state.pending }, bases: { ...state.bases }, slot: state.slot };
  if (same && current) {
    const cloudHasIt = !state.pending[edited.id];
    if (versionOf(current) === state.openedAt) { if (cloudHasIt) state.bases[edited.id] = current.updatedAt; }
    else if (!cloudHasIt || !syncTokenValue()) return keepBoth();
    // The cloud has the newer version. Send the time this writing started from, so it answers 409.
    else if (state.bases[edited.id] === current.updatedAt) state.bases[edited.id] = state.base;
  }
  const wasEditing = state.editing, noteOpen = state.noteOpen && !clearNote;
  const shown = view ?? (wasEditing || !same || !["sing", "more"].includes(state.view) ? "read" : state.view);
  const previous = same && current ? opened : current;
  const remainingNote = !clearNote && carry ? $("ll-note").value : "";
  const remainingLine = remainingNote ? $("ll-note-line").value : "";
  const remainingKind = remainingNote ? $("ll-listen-kind").value : "note";
  const flowEdits = carry ? state.flowEdits : {}, flowAt = carry ? state.flowAt : null;
  const singing = carry && !same ? Singing.editing(opened.id) : null;
  // Save other visible notebook fields too; saving a note must never erase an
  // unfinished sound annotation or source setting elsewhere on the same page.
  if (carry) {
    edited.result ||= {};
    edited.result.soundNote = $("ll-sound-note").value;
    edited.result.audioUrl = $("ll-audio-url").value;
    edited.seed = $("ll-seed").value;
    edited.sourceUrl = $("ll-source-url").value;
    edited.settings = { ...edited.settings, ...controls() };
  }
  const next = NB.checkpoint(previous, edited, nowFor(previous));
  state.library = [next, ...state.library.filter(i => i.id !== next.id)];
  state.pending[next.id] = true;
  const finished = carry ? state.draft : null;
  if (ownsSlot(finished?.key)) state.slot = null;
  const saved = persist() || DraftStore.without(finished, persist);
  // Not stored: the notebook stays as it was, and these words stay as a draft.
  if (!saved) Object.assign(state, before);
  const openedAt = saved ? versionOf(next) : same ? state.openedAt : null;
  const base = !saved && same ? state.base : state.bases[next.id] ?? null;
  state.working = NB.clone(next); state.result = state.working.result;
  state.editing = saved ? shown === "write" : wasEditing; state.otherTab = false; state.noteOpen = noteOpen;
  state.openedAt = openedAt; state.base = base;
  state.draft = same ? finished : null;
  setFields(state.working);
  state.clean = saved ? cleanFields() : "";
  setNoteLines(NB.body(state.working), remainingLine);
  state.flowEdits = flowEdits; state.flowAt = flowAt;
  $("ll-note").value = remainingNote;
  $("ll-listen-kind").value = remainingKind;
  if (singing) Singing.restore({ ...singing, id: next.id });
  const kept = saveDraft();
  if (!saved) {
    if (kept) {
      state.storageFailed = false;
      status("端末の空きが足りず、詩として残せませんでした。書きかけとして残しています。バックアップを取ってください。", true);
    }
    renderWork();
    return false;
  }
  if (!same) DraftStore.drop(finished);
  makeSure(next);
  // 読む画面は、直していた所をそのまま見せる。
  renderWork(); renderLibrary(); showWork(shown, { top: same ? null : 0 });
  status(message);
  if (syncTokenValue()) await cloudPush();
  return true;
}
async function saveFinal() {
  const item = NB.clone(state.working), text = $("ll-view-final").value, title = $("ll-title").value.trim();
  const kept = state.library.some(i => i.id === item.id);
  saveDraft();
  if (!text.trim()) {
    if (!kept && !state.dirty) return openShelf();
    status(kept ? "本文が空です。一行書くか、「元に戻す」で直す前の形に戻せます。" : "一行書くと、詩として残ります。");
    return $("ll-view-final").focus();
  }
  // 何も変えていなければ、新しい形を増やさない。
  if (kept && !state.dirty && !state.otherTab) { finishEditing(); return lookAgain(); }
  item.title = title || "無題";
  const changed = kept && NB.body(item) !== text;
  item.result ||= {}; item.result.final = text; item.result.title = item.title;
  item.result.draft ??= text;
  await commitItem(item, changed ? "直して残しました。前の形は「その他」にあります" : "残しました");
}
// 前の形に戻す。今の形は履歴に入るので、また戻せる。
async function restoreForm(text) {
  const item = NB.clone(state.working);
  item.result ||= {}; item.result.final = text;
  await commitItem(item, "この形に戻しました。さっきまでの形も残っています", { view: "read" });
}
async function addNote(event) {
  event.preventDefault(); const text = $("ll-note").value.trim(); if (!text) return;
  const item = NB.clone(state.working); item.result ||= {};
  const note = { id: crypto.randomUUID(), text, createdAt: new Date().toISOString() };
  const line = $("ll-note-line").value;
  if (item.result.listeningRoute) note.listeningKind = NB.listeningKind({listeningKind:$("ll-listen-kind").value});
  else if (line) note.quote = line;
  item.result.notes = [...(item.result.notes || []), note];
  await commitItem(item, item.result.listeningRoute ? "感想を残しました" : "ひとことを残しました（本文の下にあります）", { clearNote: true });
  if (state.view === "read") $("ll-open-note").focus({ preventScroll: true });
}
async function putAway(on) {
  const item = NB.clone(state.working);
  item.settings = { ...item.settings, putAway: on ? new Date().toISOString() : undefined };
  await commitItem(item, on ? "片づけました" : "一覧に戻しました", { view: "read" });
}
async function forkDraftToLibrary() {
  saveDraft(); // 書きかけは元の詩に残る。写しは、残してある本文から作る。
  const copy = NB.fork(state.working, uid(), new Date().toISOString());
  await commitItem(copy, "写しを作りました。こちらを直しても、元の詩は変わりません", { view: "write" });
}
function renderProductionPreview() {
  if (!state.working) return;
  const item = state.working;
  const packet = buildProductionPacket(item.title, NB.body(item), controls(), item.result?.scene);
  $("ll-view-suno").textContent = [item.result?.production || item.result?.suno || "", item.result?.soundNote || "", flowSheet(item), packet].filter(Boolean).join("\n\n");
}
function generate() {
  const seed = $("ll-seed").value;
  const parts = classify(splitSeed(seed));
  state.reroll += 1;
  const built = buildDraft(parts, { ...controls(), seed });
  state.generated = built; state.generatedForId = state.working.id; $("ll-view-draft").textContent = built.draft;
  if (!built.draft) {
    status("「書き出しのヒント」の景色・しぐさか、ネタ断片を一行書いてください。");
    return;
  }
  $("ll-view-draft").parentElement.open = true;
  status("下書きを試しました。今の本文はそのままです。");
}
async function copyText(text, label = "本文", button = null) {
  if (!text) { status("コピーする内容がまだありません。"); return; }
  try { await navigator.clipboard.writeText(text); status(`${label}をコピーしました`); said(button, "コピーしました"); }
  catch (error) { status("コピーできませんでした。文字を選んでコピーしてください。"); }
}
// asked: 本人が押したとき。自動で読むときは、うまくいっても知らせない。
// settled: 競合を片づけた詩 { id, seen }。seen は、写しに残した画面がもとにしていた版。
async function cloudPull(asked = false, settled = null) {
  if (state.busy) return false;
  // 欄に貼ったキーは、つながるまで覚えない。前からのキーは、その間もそのまま。
  const key = asked ? $("ll-sync-token-main").value.trim() : state.token;
  if (!key) { if (asked) status("同期キーを貼り付けてください"); return false; }
  if (!usableKey(key)) {
    if (key === state.token) state.cloudStatus = "key";
    if (asked) status("このキーは使えません。前からつないでいる端末でコピーした物を、そのまま貼ってください。", true);
    renderCloudState();
    return false;
  }
  state.busy = true; renderCloudState();
  try {
    const response = await fetch("api/lyric-drafts?limit=500", { headers: syncHeaders(key), cache: "no-store" });
    if (response.status === 401) throw Object.assign(new Error("同期キーが違うようです"), { key: true });
    if (!response.ok) throw new Error("通信できませんでした");
    const { drafts } = await response.json(); if (!Array.isArray(drafts)) throw new Error("届いた内容を読めませんでした");
    if (key !== state.token) {
      state.token = key;
      try { localStorage.setItem(SYNC_TOKEN_KEY, key); } catch { status("同期キーを、この端末に残せませんでした。", true); }
    }
    // Another page may have saved while this one was waiting for the cloud.
    syncNotebook();
    const theirs = id => drafts.find(item => item.id === id);
    const kept = settled && state.library.find(item => item.id === settled.id);
    if (kept && theirs(kept.id)) {
      // 別の画面で仕上げて、まだ送っていない形が端末にあれば、それも別の詩として残す。
      if (state.pending[kept.id] && ![settled.seen, versionOf(theirs(kept.id))].includes(versionOf(kept))) {
        const extra = NB.fork(kept, uid(), nowFor(kept));
        state.library = [extra, ...state.library]; state.pending[extra.id] = true;
      }
      delete state.pending[kept.id]; delete state.conflicts[kept.id]; justSaved.delete(kept.id);
    }
    // A legacy browser may have saved a newer local revision without syncing it.
    // Keep it pending instead of replacing it with an older cloud record.
    // 片づけた詩だけは別。こちらの形はもう写しにあるので、時刻に関係なくクラウドの形を受け取る。
    for (const local of state.library) {
      const remote = theirs(local.id);
      if (!remote) continue;
      if (remote.updatedAt === local.updatedAt && NB.body(remote) === NB.body(local)) {
        // 送った物は届いていて、返事だけが届かなかった。
        delete state.pending[local.id]; delete state.conflicts[local.id];
      } else if (local.id !== kept?.id && Date.parse(local.updatedAt) > Date.parse(remote.updatedAt)) state.pending[local.id] = true;
    }
    state.library = NB.mergeCloud(state.library, drafts, state.pending);
    // Every work with unfinished writing, here or in another page, keeps the base it started from.
    const writing = new Set(DraftStore.list().rows.map(row => row.draft.item.id));
    if (state.dirty) writing.add(state.working.id);
    for (const item of drafts) if (!state.pending[item.id] && !writing.has(item.id)) state.bases[item.id] = item.updatedAt;
    state.cloudLoaded = true; state.cloudStatus = "connected";
    if (asked) $("ll-cloud-settings-main").open = false;
    const stored = persist();
    if (!state.working && state.wanted) loadDraftFromLibrary(state.wanted);
    // Do not replace an open editor, memo or an offline revision during a pull.
    if (state.working && !state.dirty && !state.pending[state.working.id]) {
      const fresh = state.library.find(i => i.id === state.working.id);
      if (fresh && versionOf(fresh) !== state.openedAt) refreshItem(fresh);
    }
    if (!stored) return false;
    const unsent = state.library.filter(item => state.pending[item.id] && !state.conflicts[item.id]).length;
    if (asked) status("つながりました。" + (drafts.length ? `${drafts.length}篇を読みました。` : "") + (unsent ? `この端末の${unsent}篇は、「送る」を押すと、ほかの端末でも読めます。` : ""));
    return true;
  } catch (error) {
    // 自動で読んだときは、うまくいかなくても欄を開かず、画面も動かさない。一覧の1行だけで知らせる。
    if (key === state.token) state.cloudStatus = error.key ? "key" : "error";
    if (asked) status(`${error.key ? error.message : "今はつながりません"}。この端末の詩はそのまま読めます。`);
    return false;
  }
  finally { state.busy = false; renderLibrary(); }
}
async function cloudPush() {
  if (state.busy || !syncTokenValue()) return false;
  if (!usableKey(state.token)) {
    state.cloudStatus = "key"; renderCloudState();
    status("この端末に残しました。同期キーが違うようなので、ほかの端末には送っていません。");
    return false;
  }
  if (state.otherTab) { status(OTHER_TAB, true); return false; }
  syncNotebook();
  state.busy = true; renderCloudState();
  let sent = 0;
  const tooLong = [];
  try {
    for (const id of Object.keys(state.pending)) {
      const found = state.library.find(i => i.id === id);
      if (state.conflicts[id] || !state.pending[id] || !found) continue;
      const item = NB.clone(found);
      const response = await fetch("api/lyric-drafts", { method: "POST", headers: syncHeaders(), body: JSON.stringify({ drafts: [{ ...item, baseUpdatedAt: state.bases[id] ?? null }] }) });
      syncNotebook();
      if (response.status === 409) {
        // Another page on this device may already have sent this very version.
        if (state.bases[id] !== item.updatedAt) state.conflicts[id] = true;
        if (!persist()) return false;
        continue;
      }
      if (response.status === 401) throw Object.assign(new Error("同期キーが違うようです"), { key: true });
      if (response.status === 413) { tooLong.push(item.title || "無題"); continue; }
      if (!response.ok) throw new Error("今はつながりません");
      sent += 1;
      state.bases[id] = item.updatedAt;
      if (state.library.find(i => i.id === id)?.updatedAt === item.updatedAt) delete state.pending[id];
      if (!persist()) return false;
    }
    state.cloudStatus = "connected";
    const remaining = Object.keys(state.pending).length;
    if (Object.keys(state.conflicts).length) status("ほかの端末に新しい形があったので、上書きせずに止めました。その詩を開いて確かめてください。", true);
    else if (tooLong.length) status(`「${tooLong[0]}」は、前の形やひとことが多すぎて送れません。この端末には残っています。バックアップを取ってください。`, true);
    else if (remaining) status(`この端末に残しました。まだ送っていない新しい変更が${remaining}篇あります。`);
    else if (sent) status("残しました。ほかの端末でも読めます");
    return true;
  } catch (error) {
    state.cloudStatus = error.key ? "key" : "error";
    status(`この端末に残しました。ほかの端末にはまだ送っていません（${error instanceof TypeError ? "電波がないようです" : error.message}）。`);
    return false;
  }
  finally { state.busy = false; renderLibrary(); renderSaved(); }
}
async function resolveConflict() {
  syncNotebook();
  const opened = state.working, oldId = opened.id, fromOtherTab = state.otherTab, seen = state.openedAt;
  // 前に押したとき、写しはできたのに、もとの詩を読めなかった。写しは増やさず、続きから。
  const copied = !fromOtherTab && !state.dirty && state.library.some(i => i.settings?.forkedFrom === oldId && sameWords(i, opened));
  if (copied) return settleConflict(oldId, seen);
  const now = new Date().toISOString();
  let copy = NB.fork(opened, uid(), now);
  const text = $("ll-view-final").value;
  if (state.editing && text.trim()) {
    const edited = NB.clone(copy);
    edited.title = `${$("ll-title").value.trim() || "無題"}（写し）`;
    edited.result ||= {}; edited.result.final = text; edited.result.title = edited.title;
    copy = NB.checkpoint(NB.body(copy) ? copy : null, edited, now);
  }
  // First persist the local version under its own id, then refresh the original.
  // 書きかけのひとことなどは、写しのほうへ一緒に移る。
  if (!(await commitItem(copy, "こちらを別の詩として残しました", { carry: true, view: "read" })) || fromOtherTab) return;
  await settleConflict(oldId, seen);
}
function sameWords(copy, item) {
  const words = i => JSON.stringify([NB.body(i), i.result?.notes || [], i.result?.soundNote || "", i.result?.audioUrl || ""]);
  return copy.title === `${item.title || "無題"}（写し）` && words(copy) === words(item);
}
// もとの詩を、ほかの端末で直した形にする。読めるまでは、未送信と競合の印を消さない。
async function settleConflict(id, seen) {
  if (!(await cloudPull(false, { id, seen })) || state.conflicts[id]) {
    status("こちらは別の詩として残しました。もとの詩は、つながるときに開いて、もう一度押すと片づきます。", true);
    return;
  }
  await cloudPush();
  if (!Object.keys(state.pending).length) status("両方残しました。もとの詩は、ほかの端末で直した形になりました");
}
// 控えは、手元に渡ったと分かるまで「取れた」と言わず、一覧の知らせも消さない。
function backupKept(at, message) {
  try { localStorage.setItem(BACKUP_KEY, at); } catch { /* The file is what matters. */ }
  state.backupAt = ""; $("ll-backup-check").hidden = true;
  status(message); renderCloudState();
}
async function exportLibraryJson() {
  syncNotebook(); saveDraft();
  const workspaces = DraftStore.list().rows.map(row => row.draft);
  // workspace は、書きかけを1件だけ読む以前の版のために残す。
  const payload = { format: "music-stack-lyric-lab-library", version: 2, exportedAt: new Date().toISOString(), drafts: state.library, workspace: workspaces[0] ?? null, workspaces };
  const text = JSON.stringify(payload, null, 2), name = `lyric-lab-${payload.exportedAt.slice(0, 10)}.json`;
  // iPhone：「ファイルに保存」や自分あてのメールを選ぶ画面を出す。渡せたかどうかも分かる。
  let file = null;
  try { file = navigator.canShare ? new File([text], name, { type: "application/json" }) : null; } catch { /* Save it as a download instead. */ }
  if (file && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return backupKept(payload.exportedAt, "バックアップを渡しました");
    } catch (error) {
      if (error.name === "AbortError") return status("バックアップは、まだ取れていません");
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = node("a"); a.href = url; a.download = name; a.click();
  // 保存の確認を出したまま待つ端末があるので、しばらく捨てない。
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  state.backupAt = payload.exportedAt;
  $("ll-backup-name").textContent = name; $("ll-backup-check").hidden = false;
  status("書き出しを始めました");
}
async function importLibraryJson(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text()); const all = Array.isArray(data) ? data : data.drafts;
    if (!Array.isArray(all)) throw new Error("format");
    // 形の違う物が混じっていても、読める詩は足す。
    const drafts = all.filter(NB.validItem), unread = all.length - drafts.length;
    if (unread && !drafts.length) throw new Error("format");
    const written = (Array.isArray(data.workspaces) ? data.workspaces : [data.workspace]).filter(w => w?.dirty);
    const workspaces = written.filter(w => DraftStore.valid(w) && NB.validItem(w.item)), skipped = written.length - workspaces.length;
    syncNotebook();
    const before = { library: state.library, pending: { ...state.pending } };
    // Import as separate copies: never overwrite an existing/cloud version.
    // 同じ詩がもうある時だけ、見分けられる題にする。並びは、書き出した時のまま。
    const copies = new Map(), now = new Date().toISOString();
    const here = new Set(before.library.flatMap(item => [item.id, item.title]));
    const twin = draft => here.has(draft.id) || here.has(draft.title || "無題");
    for (const draft of [...drafts].reverse()) {
      const item = NB.fork(draft, uid(), now);
      item.title = `${draft.title || "無題"}${twin(draft) ? "（読込）" : ""}`;
      if (draft.settings?.putAway) item.settings.putAway = draft.settings.putAway;
      copies.set(draft.id, { item, draft });
      state.library = [item, ...state.library]; state.pending[item.id] = true;
    }
    if (!persist()) {
      Object.assign(state, before); state.storageFailed = false;
      renderLibrary(); status("端末の空きが足りず、バックアップを読み込めませんでした。今ある詩と書きかけはそのままです。", true);
      return;
    }
    for (const saved of workspaces) {
      // Attach a draft to the copy it was written on. One with its own words in the work stays separate.
      const copy = copies.get(saved.item.id);
      const attached = copy && versionOf(copy.draft) === versionOf(saved.item);
      const item = attached ? NB.clone(copy.item) : { ...NB.clone(saved.item), id: uid() };
      const sameTitle = attached && (saved.title || "無題") === (copy.draft.title || "無題");
      DraftStore.put({ ...NB.clone(saved), item, openedAt: attached ? versionOf(item) : null, base: null,
        title: sameTitle ? item.title : saved.title, singingDraft: saved.singingDraft ? { ...saved.singingDraft, id: item.id } : null });
    }
    if (unsafe()) storageWarning();
    else status(`${drafts.length}篇${workspaces.length ? `と書きかけ${workspaces.length}件` : ""}を、${drafts.some(twin) ? "別の詩として" : ""}足しました。${unread ? `${unread}篇は読めませんでした。` : ""}${skipped ? `書きかけ${skipped}件は読めませんでした。` : ""}`, unread + skipped > 0);
    renderLibrary();
  } catch (error) { status("バックアップを読み込めませんでした。Lyric Labで書き出したファイルを選んでください。"); }
}
// 読んでいた行のまま書き始められるように、画面の上のほうに見えている文字の位置を調べる。
function readingPlace() {
  try {
    const poem = $("ll-poem"), box = poem.getBoundingClientRect();
    if (box.bottom <= window.innerHeight * .8 && box.top >= 0) return null; // 全部見えている
    const spot = document.caretRangeFromPoint(box.left + box.width / 2, Math.max(box.top + 10, window.innerHeight * .35));
    return spot && poem.contains(spot.startContainer) ? spot.startOffset : null;
  } catch { return null; }
}
function startEditing(onTitle = false) {
  const place = onTitle ? null : readingPlace();
  saveDraft();
  syncNotebook();
  const latest = state.library.find(i => i.id === state.working.id);
  if (latest && !state.dirty && versionOf(latest) !== state.openedAt) openItem(latest);
  state.editing = true;
  saveDraft();
  renderWork(); showWork("write", { top: null });
  const field = $(onTitle ? "ll-title" : "ll-view-final"), at = place ?? field.value.length;
  field.focus({ preventScroll: place !== null });
  field.setSelectionRange?.(at, at);
}
function undoEditing() {
  const item = state.working, kept = state.library.some(i => i.id === item.id);
  if (textChanged() && !window.confirm(kept ? "直す前の形に戻しますか？　今回直した題と本文は消えます。" : "この書きかけを消しますか？")) return;
  if (!kept) { dropDraft(); state.working = null; return openShelf(); }
  $("ll-title").value = item.title === "無題" ? "" : item.title || "";
  putText(NB.body(item));
  finishEditing();
  lookAgain();
}
// 打つたびに残す。最初の画面の欄なら、その文字から新しい1篇が始まる。
function onType({ target }) {
  if (target === $("ll-view-final")) {
    growPage();
    if (!state.working) {
      if (!target.value.trim()) return;
      startNewDraft();
    }
  }
  if (state.working && !target.closest("#ll-shelf, #ll-singing, #ll-player")) markDirty();
}
// キーボードが出ている間、上の「できた」と下の欄を、見えている範囲の中に置く。
function followKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  const lift = () => {
    const hidden = document.documentElement.clientHeight - view.height, up = view.scale < 1.05 && hidden > 80;
    const px = value => (up ? Math.max(0, Math.round(value)) : 0) + "px";
    $("ll-app").style.setProperty("--above", px(view.offsetTop));
    $("ll-app").style.setProperty("--below", px(hidden - view.offsetTop));
  };
  view.addEventListener("resize", lift);
  view.addEventListener("scroll", lift);
}
function bindNotebook() {
  Singing.bind();
  followKeyboard();
  $("ll-app").addEventListener("input", onType);
  $("ll-app").addEventListener("compositionend", onType);
  $("ll-back").onclick = stepBack;
  $("ll-open-more").onclick = () => showWork("more");
  $("ll-open-note").onclick = openNote;
  $("ll-close-note").onclick = closeNote;
  $("ll-open-help").onclick = () => $("ll-help").showModal();
  $("ll-status-close").onclick = () => status("");
  $("ll-flow-line").onchange = () => { state.flowAt=Number($("ll-flow-line").value); selectFlow(); };
  $("ll-flow-reading").oninput = changeFlow;
  $("ll-flow-style").onchange = changeFlow;
  $("ll-flow-breath").onchange = changeFlow;
  $("ll-flow-mode").onchange = stopFlowPreview;
  for (const id of ["ll-bpm", "ll-meter"]) $(id).addEventListener("input", () => {
    if (state.working && canSing(state.working)) drawFlow();
  });
  $("ll-flow-play").onclick = () => { Singing.pause(); previewFlow(); };
  $("ll-slower").onclick = () => stepTempo(-4);
  $("ll-faster").onclick = () => stepTempo(4);
  $("ll-flow-save").onclick = keepFlow;
  $("ll-flow-midi").onclick = exportFlowMidi;
  document.addEventListener?.("visibilitychange", () => { if (document.hidden) { saveDraft(); stopFlowPreview(); } else lookAgain(true); });
  $("ll-listen-open").onclick = openListeningNote;
  $("ll-listen-route").onchange = $("ll-listen-view").onchange = refreshListeningChoice;
  $("ll-listen-filter").onchange = renderListeningQueue;
  $("ll-listen-kind").onchange = () => {
    if (state.working?.result?.listeningRoute) $("ll-note").placeholder = listeningExample(state.working.result.listeningRoute);
  };
  $("ll-listen-report").ontoggle = () => { $("ll-report-text").value = $("ll-listen-report").open ? listeningReport() : ""; };
  $("ll-copy-report").onclick = async () => {
    const field = $("ll-report-text");
    if (!field.value) return;
    try {
      await navigator.clipboard.writeText(field.value);
      status("この内容をコピーしました"); said($("ll-copy-report"), "コピーしました");
    } catch {
      field.focus(); field.select(); status("選んだ所をコピーしてください。");
    }
  };
  refreshListeningChoice();
  $("ll-copy-listening").onclick = async () => {
    const item = state.working;
    const link = listeningLink(item.result?.listeningRoute);
    if (!link) return;
    const notes = item.result.notes.map(note => `${dateLabel(note.createdAt)}　【${NB.listeningKinds[NB.listeningKind(note)]}${note.checkedAt ? " · 確かめた" : ""}】${note.text}`);
    const text = [link.label, link.value, ...notes].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      status("感想をコピーしました。チャットに貼り付けて渡せます"); said($("ll-copy-listening"), "コピーしました");
    } catch {
      const field = $("ll-listen-copy-fallback");
      field.hidden = false; field.value = text; field.focus(); field.select();
      status("選んだ感想をコピーして、チャットに貼り付けてください。");
    }
  };
  $("ll-edit").onclick = () => startEditing();
  // 題のない詩は、「無題」を押すと題を書ける。
  $("ll-work-title").onclick = () => { if ($("ll-work-title").className && !isMemo(state.working)) startEditing(true); };
  $("ll-start-write").onclick = () => $("ll-view-final").focus();
  $("ll-cancel-edit").onclick = undoEditing;
  $("ll-save-final").onclick = saveFinal;
  $("ll-discard-draft").onclick = discardDraft;
  $("ll-note-form").onsubmit = addNote;
  $("ll-fork-draft").onclick = forkDraftToLibrary;
  $("ll-put-away").onclick = () => putAway(true);
  $("ll-bring-back").onclick = () => putAway(false);
  $("ll-conflict-fork").onclick = resolveConflict;
  $("ll-copy-view").onclick = () => copyText(NB.body(state.working), "本文", $("ll-copy-view"));
  $("ll-save-sound").onclick = async () => {
    const raw = $("ll-audio-url").value.trim(); if (raw && !normalizedSourceUrl(raw)) { status("リンクは http か https で始まるものを入れてください。"); return; }
    const item = NB.clone(state.working); item.result ||= {}; item.result.soundNote = $("ll-sound-note").value; item.result.audioUrl = raw;
    if (await commitItem(item, "声と音のメモを残しました")) said($("ll-save-sound"), "残しました");
  };
  $("ll-save-settings").onclick = async () => {
    const item = NB.clone(state.working); item.seed = $("ll-seed").value; item.sourceUrl = $("ll-source-url").value;
    item.settings = { ...item.settings, ...controls() };
    if (await commitItem(item, "素材・設定を残しました")) said($("ll-save-settings"), "残しました");
  };
  $("ll-build").onclick = generate;
  $("ll-form").onchange = () => { resetDraftPreview(); showPattern(); };
  $("ll-writing").addEventListener("input", () => {
    resetDraftPreview();
    $("ll-pattern-status").textContent = "";
  });
  $("ll-draw-question").onclick = () => drawHint("question");
  $("ll-draw-scenery").onclick = () => drawHint("scenery");
  $("ll-append-gesture").onclick = appendGesture;
  $("ll-use-draft").onclick = async () => {
    if (!state.generated?.draft || state.generatedForId !== state.working.id) return;
    saveDraft();
    const copy = NB.fork(state.working, uid(), new Date().toISOString());
    copy.settings = { ...copy.settings, ...controls() };
    copy.seed = $("ll-seed").value;
    copy.result = { ...state.generated, final: state.generated.draft, status: "working" };
    await commitItem(copy, "試した下書きを、別の詩にしました");
  };
  for (const id of ["ll-copy-ai-handoff", "ll-copy-gesture"]) $(id).onclick = () => copyText(buildAiHandoffPacket(), "AIに相談する文", $(id));
  $("ll-copy-production").onclick = () => { renderProductionPreview(); copyText($("ll-view-suno").textContent, "制作メモ", $("ll-copy-production")); };
  $("ll-copy-intake-prompt").onclick = () => copyText(INTAKE_PROMPT, "思想質問", $("ll-copy-intake-prompt"));
  $("ll-distill-to-seed").onclick = () => { const lines = distillProfile($("ll-distill").value).anchors || []; $("ll-seed").value = [$("ll-seed").value, ...lines].filter(Boolean).join("\n"); markDirty(); };
  $("ll-library-search-main").oninput = e => { state.librarySearch = e.target.value; renderLibrary(); };
  $("ll-connect").onclick = () => cloudPull(true); $("ll-cloud-push-main").onclick = cloudPush;
  $("ll-keep-copy").onclick = () => { openConnection(); $("ll-export-json").focus({ preventScroll: true }); };
  // 画面の下のほうで開いた物は、中身が見える所まで送る。本人が押したときだけ。
  $("ll-app").addEventListener("click", e => {
    const box = e.target.closest("summary")?.parentElement;
    if (box) setTimeout(() => {
      const { top, bottom } = box.getBoundingClientRect(), floor = $("ll-toast").parentElement.getBoundingClientRect().top;
      if (box.open && bottom > floor && top > window.innerHeight * .35) box.scrollIntoView({ block: "start" });
    });
  });
  $("ll-sync-token-main").oninput = renderCloudState;
  $("ll-disconnect").onclick = () => {
    if (!window.confirm("つなぐのをやめますか？　詩はこの端末に残ります。もう一度つなぐには、同期キーが要ります。")) return;
    try { localStorage.removeItem(SYNC_TOKEN_KEY); } catch { /* The page forgets it anyway. */ }
    state.token = ""; $("ll-sync-token-main").value = "";
    state.cloudLoaded = false; state.cloudStatus = "idle";
    renderLibrary(); status("つなぐのをやめました。詩はこの端末に残っています");
  };
  $("ll-sync-token-main").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); void cloudPull(true); } };
  $("ll-copy-token").onclick = () => copyText(syncTokenValue(), "同期キー", $("ll-copy-token"));
  $("ll-export-json").onclick = exportLibraryJson;
  $("ll-backup-found").onclick = () => backupKept(state.backupAt, "バックアップを確かめました");
  $("ll-import-json").onclick = () => $("ll-import-file").click();
  $("ll-import-file").onchange = e => { void importLibraryJson(e.target.files?.[0]); e.target.value = ""; };
  // Drafts are stored as they are typed; only warn when storage refused them.
  window.addEventListener("beforeunload", e => { if (unsafe()) { e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("pagehide", () => { saveDraft(); });
  window.addEventListener("storage", e => { if (e.key === null || e.key === NOTEBOOK_KEY || (!state.working && DraftStore.owns(e.key))) lookAgain(); });
  window.addEventListener("online", () => { if (syncTokenValue()) void cloudPush(); });
  window.addEventListener("popstate", followAddress);
  window.addEventListener("hashchange", () => { if (!landing) followAddress(); });
}
function openFromAddress() {
  if (location.hash === "#listen-notes") return selectListeningRoute();
  showView("shelf");
  if (!location.hash.startsWith("#work=")) return;
  const id = decodeURIComponent(location.hash.slice(6)), view = history.state?.view;
  // 詩の住所を直接開いたときも、戻る操作で一覧に着くようにする。
  if (!history.state?.depth) history.replaceState({ depth: 0, view: "shelf" }, "", "#shelf");
  loadDraftFromLibrary(id, view);
}
// 書く欄を開ける。ここまで来れば、打った言葉は残る。
function ready() {
  const field = $("ll-view-final");
  $("ll-app").dataset.ready = "1";
  $("ll-loading").hidden = true;
  field.readOnly = false;
  // 待つ間に欄を押していたら、もう一度押したときにキーボードが出るようにする。
  if (document.activeElement === field && window.matchMedia?.("(pointer: coarse)").matches) field.blur();
}
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
// 届いていない部品があれば、ここで止まる（画面の最後の script が、そう伝える）。
void [DraftStore, flowLines, Singing];
const early = $("ll-view-final").value;
restoreNotebook(); bindNotebook(); ready(); renderLibrary();
// 始まる前に欄へ入っていた文字も、1篇として残す。
if (early.trim()) { showView("shelf"); onType({ target: $("ll-view-final") }); }
else openFromAddress();
if (syncTokenValue()) void cloudPull();
if ("serviceWorker" in navigator) window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
