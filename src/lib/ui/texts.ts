import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

/**
 * UI エディタの「テキスト」で編集できる文章。
 *   default: 何も設定していないときの文章
 *   vars   : 文章の中で {名前} と書くと、その値に置き換わるもの（説明・見本の値）
 * 管理者が変えた文章は Game_Texts（key → value）に保存し、なければ default を使う
 */
export type TextDef = {
  group: string;
  label: string;
  default: string;
  vars?: Record<string, { desc: string; sample: string }>;
};

const V = {
  what: { desc: "手に入れたもの（例: きずぐすり ×2）", sample: "きずぐすり ×2" },
  enemies: { desc: "出てきた敵（例: ぷにスライム Lv3、…）", sample: "ぷにスライム Lv3、はっぱリス Lv2" },
  monster: { desc: "仲間になったモンスター（例: はっぱリス Lv2）", sample: "はっぱリス Lv2" },
  amount: { desc: "クリア報酬の額", sample: "300" },
  count: { desc: "宝箱の数", sample: "3" },
  name: { desc: "名前", sample: "ひのこウサギ" },
  exp: { desc: "もらった経験値", sample: "120" },
  levels: { desc: "上がったレベル", sample: "2" },
  item: { desc: "アイテムの名前", sample: "きずぐすり" },
  quantity: { desc: "個数・額", sample: "2" },
  unit: { desc: "通貨の単位（例: P）", sample: "P" },
  position: { desc: "マスの番号", sample: "3" },
  total: { desc: "全部のマスの数", sample: "5" },
  route: { desc: "選んだ道の名前", sample: "川沿いの道" },
} as const;

export const TEXTS = {
  // ---- 探索の記録（探索の画面に 1 行ずつ出る）
  "log.start": { group: "探索の記録", label: "探索の始まり（まだ何も起きていないとき）", default: "探索を始めます…" },
  "log.nothing": { group: "探索の記録", label: "何も起きなかったマス", default: "何も見つからなかった。" },
  "log.route_nothing": { group: "探索の記録", label: "選択イベント: イベント候補のない道を進んだ", default: "{route}を進んだ。…何も起きなかった。", vars: { route: V.route } },
  "log.choice": { group: "探索の記録", label: "分かれ道（以前の記録。選択イベントができる前）", default: "分かれ道があった。" },
  "log.special_chest": { group: "探索の記録", label: "選択イベント: 特別な宝箱を見つけた", default: "{route}を進むと、特別な宝箱を見つけた！ 中身はクリアしてからのお楽しみ。", vars: { route: V.route } },
  "log.special_chest_empty": { group: "探索の記録", label: "選択イベント: 特別な宝箱が空っぽだった", default: "{route}を進むと、特別な宝箱を見つけた！ …しかし空っぽだった。", vars: { route: V.route } },
  "log.house": { group: "探索の記録", label: "選択イベント: モンスターハウス", default: "{route}を進むと、モンスターハウスだった！ {enemies} が襲いかかってきた！", vars: { route: V.route, enemies: V.enemies } },
  "log.house_chest": { group: "探索の記録", label: "モンスターハウスに勝ったあと（勝った文のうしろに続く）", default: "特別な宝箱を手に入れた！" },
  "log.fishing": { group: "探索の記録", label: "選択イベント: 釣りで手に入れた", default: "{route}で釣りをした。{what} が釣れた！", vars: { route: V.route, what: V.what } },
  "log.fishing_miss": { group: "探索の記録", label: "選択イベント: 釣りで何も釣れなかった", default: "{route}で釣りをした。…何も釣れなかった。", vars: { route: V.route } },
  "log.fishing_early": { group: "探索の記録", label: "釣り: 早く合わせすぎた", default: "{route}で釣りをした。…早く合わせすぎて、逃げられた。", vars: { route: V.route } },
  "log.fishing_late": { group: "探索の記録", label: "釣り: 合わせるのが遅かった", default: "{route}で釣りをした。…合わせるのが遅く、逃げられた。", vars: { route: V.route } },
  "log.fishing_snapped": { group: "探索の記録", label: "釣り: 糸が切れた", default: "{route}で釣りをした。…糸が切れてしまった！", vars: { route: V.route } },
  "log.fishing_escaped": { group: "探索の記録", label: "釣り: ファイトで逃げられた", default: "{route}で釣りをした。…あと少しのところで逃げられた。", vars: { route: V.route } },
  "log.gathering": { group: "探索の記録", label: "選択イベント: 採取で手に入れた", default: "{route}で採取をした。{what} を手に入れた！", vars: { route: V.route, what: V.what } },
  "log.gathering_miss": { group: "探索の記録", label: "選択イベント: 採取で何も取れなかった", default: "{route}で採取をした。…何も見つからなかった。", vars: { route: V.route } },
  "log.field": { group: "探索の記録", label: "落とし物を拾った", default: "何か落ちている！ {what} を手に入れた。", vars: { what: V.what } },
  "log.field_empty": { group: "探索の記録", label: "落とし物のマスだが何もなかった", default: "何か落ちている！ …中身は空っぽだった。" },
  "log.chest": { group: "探索の記録", label: "宝箱を見つけた", default: "宝箱を見つけた！ 中身はクリアしてからのお楽しみ。" },
  "log.chest_empty": { group: "探索の記録", label: "宝箱のマスだが空っぽだった", default: "宝箱を見つけた！ …しかし空っぽだった。" },
  "log.battle": { group: "探索の記録", label: "敵が現れた", default: "{enemies} が現れた！", vars: { enemies: V.enemies } },
  "log.boss": { group: "探索の記録", label: "ボスが現れた", default: "ボス {enemies} が立ちはだかる！", vars: { enemies: V.enemies } },
  "log.win": { group: "探索の記録", label: "戦闘に勝った", default: "戦闘に勝利した。" },
  "log.recruited": { group: "探索の記録", label: "勝ったあと、仲間になった（勝った文のうしろに続く）", default: "{monster} が仲間になった！", vars: { monster: V.monster } },
  "log.drops": { group: "探索の記録", label: "勝ったあと、敵がアイテムを落とした（勝った文のうしろに続く）", default: "{what} を手に入れた！", vars: { what: V.what } },
  "log.lose": { group: "探索の記録", label: "全滅した", default: "パーティは全滅してしまった…" },
  "log.flee": { group: "探索の記録", label: "戦闘から逃げた", default: "戦闘から逃げ出して、探索をあきらめた。" },
  "log.retreat": { group: "探索の記録", label: "引き返した", default: "探索を切り上げて引き返した。" },
  "log.square": { group: "探索の記録", label: "記録の左に出るマスの番号", default: "{position} マス目", vars: { position: V.position } },
  "log.boss_square": { group: "探索の記録", label: "記録の左に出る（ボスのとき）", default: "ボス" },
  "explore.progress": { group: "探索の記録", label: "右上の進み具合", default: "{position} / {total} マス", vars: { position: V.position, total: V.total } },

  // ---- 探索の操作
  "explore.pause": { group: "探索の操作", label: "ポーズのボタン", default: "ポーズ" },
  "explore.resume": { group: "探索の操作", label: "再開のボタン", default: "再開" },
  "explore.party": { group: "探索の操作", label: "編成のボタン", default: "編成" },
  "explore.party_close": { group: "探索の操作", label: "編成を閉じるボタン", default: "編成を閉じる" },
  "explore.party_note": { group: "探索の操作", label: "編成のパネルの説明", default: "探索中は、編成の入れ替えとリリースができます。次の戦闘からこの編成で戦います。" },
  "explore.items": { group: "探索の操作", label: "アイテムのボタン", default: "アイテム" },
  "explore.items_close": { group: "探索の操作", label: "アイテムを閉じるボタン", default: "アイテムを閉じる" },
  "explore.retreat": { group: "探索の操作", label: "引き返すボタン", default: "引き返す" },
  "fishing.title": { group: "釣り", label: "釣りの見出し", default: "{route}で釣りをしている…", vars: { route: V.route } },
  "fishing.wait": { group: "釣り", label: "ウキが沈むのを待っているとき", default: "ウキが沈むのを待とう…" },
  "fishing.hook": { group: "釣り", label: "合わせるボタン", default: "合わせる！" },
  "fishing.reel": { group: "釣り", label: "ファイトのボタン（押している間リールを巻く）", default: "押して巻く" },
  "fishing.warn": { group: "釣り", label: "魚が暴れそうなとき", default: "暴れるぞ！" },
  "fishing.tension": { group: "釣り", label: "テンションのゲージ", default: "糸のテンション" },
  "fishing.stamina": { group: "釣り", label: "魚の体力のゲージ", default: "魚の体力" },
  "fishing.help": { group: "釣り", label: "説明（ファイトなし）", default: "ウキが沈んだ瞬間に「合わせる！」（スペースキーでも）。早すぎても遅すぎても逃げられます。" },
  "fishing.help_fight": {
    group: "釣り",
    label: "説明（ファイトあり）",
    default: "かかったら、押している間リールを巻きます。テンションが赤に届くと糸が切れるので、「暴れるぞ！」が出たら離しましょう。時間内に魚の体力を 0 にすれば釣り上げです。",
  },
  "reveal.route": { group: "分かれ道", label: "何に当たったかの上に出る道の名前", default: "{route}を進むと…", vars: { route: V.route } },
  "reveal.special_chest": { group: "分かれ道", label: "特別な宝箱に当たった", default: "特別な宝箱だ！" },
  "reveal.monster_house": { group: "分かれ道", label: "モンスターハウスに当たった", default: "モンスターハウスだ！" },
  "reveal.fishing": { group: "分かれ道", label: "釣りに当たった", default: "釣りができそうだ！" },
  "reveal.gathering": { group: "分かれ道", label: "採取に当たった", default: "採取ができそうだ！" },
  "reveal.nothing": { group: "分かれ道", label: "何もない道だった", default: "何もなかった…" },
  "explore.choose": { group: "探索の操作", label: "選択イベント: 道を選ぶときの見出し", default: "分かれ道だ。どの道を進む？" },
  "explore.retreat_confirm": {
    group: "探索の操作",
    label: "引き返すときの確認",
    default: "引き返しますか？ここまでに拾った落とし物は持ち帰れますが、宝箱とクリア報酬はもらえません。",
  },

  // ---- 探索の結果（探索が終わったとき）
  "result.cleared": { group: "探索の結果", label: "クリアしたときの見出し", default: "探索クリア！" },
  "result.cleared_tutorial": { group: "探索の結果", label: "チュートリアルをクリアしたときの見出し", default: "チュートリアルクリア！" },
  "result.cleared_body": { group: "探索の結果", label: "クリアしたときの文", default: "拾ったものとクリア報酬 {amount} P を受け取った。", vars: { amount: V.amount } },
  "result.failed": { group: "探索の結果", label: "全滅したときの見出し", default: "全滅してしまった…" },
  "result.failed_body": { group: "探索の結果", label: "全滅したときの文", default: "この探索で拾ったアイテムと通貨は失われた。仲間になったモンスターは無事だ。" },
  "result.retreated": { group: "探索の結果", label: "引き返したときの見出し", default: "探索から戻った" },
  "result.retreated_body": { group: "探索の結果", label: "引き返したときの文", default: "拾ったものを持ち帰った。" },
  "result.retreated_chests": { group: "探索の結果", label: "引き返したとき、宝箱を持っていたら", default: "宝箱は持ち帰れなかった…（宝箱はクリアしたときだけ開けられる）" },
  "result.abandoned": { group: "探索の結果", label: "逃げたときの見出し", default: "探索をあきらめた…" },
  "result.abandoned_body": { group: "探索の結果", label: "逃げたときの文", default: "戦闘から逃げ出した。この探索で拾ったアイテムと通貨は失われた。仲間になったモンスターは無事だ。" },
  "result.to_areas": { group: "探索の結果", label: "エリア選択へのボタン", default: "エリア選択へ" },
  "result.to_monsters": { group: "探索の結果", label: "モンスターを見るボタン", default: "モンスターを見る" },

  // ---- 戦闘の結果（戦闘が終わったときの枠）
  "battle.won": { group: "戦闘の結果", label: "勝ったとき", default: "戦闘に勝利した！" },
  "battle.lost": { group: "戦闘の結果", label: "全滅したとき", default: "パーティは全滅してしまった…" },
  "battle.fled": { group: "戦闘の結果", label: "逃げたとき", default: "戦闘から逃げ出した…" },
  "battle.fled_body": { group: "戦闘の結果", label: "逃げたときの文", default: "探索をあきらめた。この探索で拾ったアイテムと通貨は失われた。" },
  "battle.exp": { group: "戦闘の結果", label: "経験値（1 体ぶん）", default: "{name} +{exp} EXP", vars: { name: V.name, exp: V.exp } },
  "battle.level_up": { group: "戦闘の結果", label: "レベルが上がった（経験値のうしろに続く）", default: "（Lv が {levels} 上がった！）", vars: { levels: V.levels } },
  "battle.drop_rare": { group: "戦闘の結果", label: "レアドロップの印（落とした文の前に付く）", default: "★レア" },
  "battle.drop": {
    group: "戦闘の結果",
    label: "敵がアイテムを落とした",
    default: "{name} は {item} ×{quantity} を落とした！",
    vars: { name: V.name, item: V.item, quantity: V.quantity },
  },
  "battle.recruited": { group: "戦闘の結果", label: "仲間になった", default: "{monster} が仲間になった！", vars: { monster: V.monster } },
  "battle.recruited_storage": { group: "戦闘の結果", label: "仲間になったが保管庫へ（仲間になった文のうしろに続く）", default: "（控えがいっぱいなので保管庫へ）" },
  "battle.continue": { group: "戦闘の結果", label: "探索を続けるボタン", default: "探索を続ける" },
  "battle.to_result": { group: "戦闘の結果", label: "結果を見るボタン", default: "結果を見る" },

  // ---- 宝箱
  "chest.title": { group: "宝箱", label: "クリアしたときの宝箱の見出し", default: "宝箱が {count} 個！ 押して開けよう", vars: { count: V.count } },
  "chest.later": { group: "宝箱", label: "クリアしたときの宝箱の注意書き", default: "開けずに閉じても、アイテム画面からあとで開けられます。" },
  "chest.unknown": { group: "宝箱", label: "開ける前の宝箱の下の文字", default: "？？？" },
  "chest.special": { group: "宝箱", label: "特別な宝箱の下に出る印", default: "特別な宝箱" },
  "chest.hint": { group: "宝箱", label: "開ける前の宝箱にカーソルを合わせたとき", default: "押して開ける" },
  "chest.opening": { group: "宝箱", label: "開けている途中", default: "開けています…" },
  "chest.item": { group: "宝箱", label: "中身（アイテム）", default: "{item} ×{quantity}", vars: { item: V.item, quantity: V.quantity } },
  "chest.currency": { group: "宝箱", label: "中身（お金）", default: "{quantity} {unit}", vars: { quantity: V.quantity, unit: V.unit } },
  "chest.open_all": { group: "宝箱", label: "全部開けるボタン", default: "全部開ける（{count} 個）", vars: { count: V.count } },
  "chest.unopened": { group: "宝箱", label: "アイテム画面の未開封の宝箱の見出し", default: "未開封の宝箱 {count} 個", vars: { count: V.count } },
} satisfies Record<string, TextDef>;

export type TextKey = keyof typeof TEXTS;
export type TextMap = Partial<Record<string, string>>;
export type TextVars = Record<string, string | number>;

/** 文章の {名前} を値に置き換える（知らない名前はそのまま残す） */
export function fillText(template: string, vars: TextVars = {}) {
  return template.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

/** 設定した文章（なければ初期の文章）に、値を入れて返す */
export function textOf(map: TextMap, key: TextKey, vars?: TextVars) {
  return fillText(map[key] ?? TEXTS[key].default, vars);
}

/** 見本の値（UI エディタのプレビュー用） */
export function sampleVars(key: TextKey): TextVars {
  const def: TextDef = TEXTS[key];
  return Object.fromEntries(Object.entries(def.vars ?? {}).map(([k, v]) => [k, v.sample]));
}

export async function loadTexts(supabase: SupabaseClient<Database>): Promise<TextMap> {
  const { data, error } = await supabase.from("Game_Texts").select("key, value");
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
}

// めったに変わらないので、ページを移動するたびに読み直さないよう覚えておく（UI エディタで保存したら消す）
let cache: Promise<TextMap> | null = null;

export function loadTextsCached(supabase: SupabaseClient<Database>): Promise<TextMap> {
  if (!cache) {
    cache = loadTexts(supabase);
    cache.catch(() => (cache = null));
  }
  return cache;
}

export function clearTextCache() {
  cache = null;
}
