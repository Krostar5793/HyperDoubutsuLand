# ハイパーどうぶつランド

モンスター育成型RPG（Webアプリ）。

## 技術スタック

- [Next.js](https://nextjs.org/) 15（App Router）+ TypeScript
- [Tailwind CSS](https://tailwindcss.com/) 4
- [Supabase](https://supabase.com/)（PostgreSQL / 認証 / Storage / Edge Functions）
- Cloudflare Workers（静的なファイルの配信だけ）

### 全体の仕組み（サーバーなし）
- 画面は `npm run build` で**静的なファイル**（`out/`）に書き出し、Cloudflare で配るだけです。Cloudflare ではプログラムを動かしません。
- ログインの確認・データの読み込みは、すべて**ブラウザ**で行います（Supabase に直接つなぐ）。
- データの保護は **Supabase 側**で行います。
  - 読み込み: RLS（自分のデータしか読めない）
  - 編成・LP・アイテム使用・管理画面の保存: DB 関数（本人か・管理者かを関数の中で確認）
  - 探索・戦闘・逃げる・合成・チュートリアル: **Edge Function `game`**（`src/edge/`。抽選や戦闘の計算をサーバー側で行うので、ブラウザでずるはできない）
- secret key（service role）は Supabase の中（Edge Function）だけで使い、Cloudflare にもブラウザにも渡しません。

## ディレクトリ構成

```
src/
  app/                 画面（App Router。すべてブラウザで組み立てる）
    login/             ログイン・新規登録・ゲスト
  edge/                Edge Function「game」の中身（探索・戦闘・合成など）
  lib/session.tsx      ログインの確認（AuthGate）とデータの読み込み（useLoad）
  lib/game/            ゲームのルール（戦闘・成長・探索・合成など）
  lib/game/api.ts      ブラウザから Edge Function「game」を呼ぶ
  lib/supabase/        Supabase クライアント（ブラウザ用）
supabase/
  config.toml          ローカル Supabase の設定
  migrations/          DB スキーマ（SQL マイグレーション）
  functions/game/      Edge Function（npm run edge:build で src/edge/ から作る）
scripts/build-edge.mjs Edge Function を 1 つのファイルにまとめる
wrangler.jsonc         Cloudflare Workers の設定（静的なファイルの配信だけ）
.env.production        本番ビルドに埋め込む Supabase の URL と publishable key（公開してよい値）
```

## 画面
| パス | 画面 |
| --- | --- |
| `/` | ホーム（メニュー、探索の再開、開発用ツール） |
| `/monsters` | 編成（バトル・スタンバイ・控え・預り所）。モンスターを選んで移動先を押すと移動・入れ替え |
| `/monsters/detail?id=…` | モンスターの詳細（ステータス、LP の振り分け、リリース） |
| `/explore` | エリア選択（バトルメンバーが 1 体以上いれば出発できる） |
| `/explore/run?id=…` | 探索中（自動で進む。ポーズ中は引き返せる） |
| `/items` | 所持品・所持金（フィールドで使えるアイテムを使う） |
| `/fusion` | 合成（親 2 体 → 子の候補・ボーナス・引き継ぐ特技を選ぶ） |
| `/help` | ヘルプ（ガイドの文章をいつでも読める） |
| `/account` | アカウント（表示名の変更、ゲストのメールアドレス登録、パスワードの設定） |
| `/welcome` | 初回ログイン時: チュートリアルを遊ぶかスキップするか |
| `/welcome/starter` | スキップしたとき: 最初のモンスターを選ぶ |
| `/admin/ui` | UI エディタ（管理者のみ） |
| `/admin/species` | 図鑑の画像・初期の特技の登録（管理者のみ） |
| `/admin/skills` | 特技エディタ（管理者のみ） |
| `/admin/status-effects` | 状態異常エディタ（管理者のみ） |
| `/admin/items` | アイテムエディタ（管理者のみ） |
| `/admin/areas` | エリアエディタ（管理者のみ） |

- **開発用ツール**: ホーム画面の下にあり、開発環境（`npm run dev`）でだけ表示されます。モンスター・ペリーカ・アイテムをもらえるので、テストプレイに使ってください。Edge Function を `ALLOW_DEV_ACTIONS=true` で動かしているときだけ使えます（ローカルの `npm run functions:serve` は `supabase/functions/.env` で設定。本番では設定しない）。
- **ローカルのサンプルデータ**: `supabase/seed.sql` は `npm run db:reset` のときに自動で入ります。クラウドには入りません。中身はモンスター 5 種・特技 8 種・ステータスダウン 4 種・アイテム 3 種・エリア「はじまりの草原」です。
- **DB の型定義**: テーブルを変えたら `npm run db:types` で `src/lib/supabase/database.types.ts` を作り直してください。

## ゲストプレイ
- ログイン画面の「登録せずにゲストで遊ぶ」で、メールアドレスなしで遊べます（Supabase の**匿名サインイン**）。
- **ゲストの扱い**
  - ゲストも、DB の上では普通のログインユーザーです。RLS などの仕組みはそのまま使えます。
  - 表示名は「ゲスト＋ID の先頭 4 文字」です。
  - ゲストは管理者になれません（`is_admin` が true でも管理者として扱いません）。
- **データを残す**: ゲストは `/account` でメールアドレスとパスワードを登録すると、データをそのまま引き継いで普通のアカウントになれます。
  - メールアドレスの確認が必要な設定のときは、確認メールのリンクを開いたあとにパスワードを設定します。
- **データが消える場合**: ゲストのままログアウトしたり、ブラウザのデータを消したりすると、そのデータには戻れません（ログアウト時に確認を出します）。
- **有効にする方法**
  - クラウド: Supabase ダッシュボードの **Authentication → Sign In / Providers** で「Allow anonymous sign-ins」をオンにします。
  - ローカル: `supabase/config.toml` の `enable_anonymous_sign_ins = true`（設定済み）。
- **公開するときの注意**
  - ゲストは誰でも何度でも作れます。Supabase の **Bot and Abuse Protection** で CAPTCHA（Cloudflare Turnstile など）を有効にすることをおすすめします。
  - 匿名サインインには、IP ごとの回数制限（初期値: 1 時間に 30 回）があります。
  - 長く使われていないゲストを定期的に削除する仕組みも、あとで用意するとよいです。

## UI エディタ（`/admin/ui`）
**基本**
- **画面の大きさ**: ゲーム画面は **1280×720（横向き 16:9）** で固定です。ウィンドウに合わせて拡大・縮小し、余白は黒帯になります。スマホを縦向きで持つと、横向きにするよう案内が出ます。
- **使える人**: 管理者だけです（`profiles.is_admin = true`）。管理者にはステータスバーに「UIエディタ」ボタンが出ます。
- **編集できる画面**: 通常の画面（ホーム・モンスター・探索・アイテム・合成・ヘルプなど）に加えて、ほかの画面に重ねて出る **戦闘** と **ガイドのウィンドウ** も編集できます。

**置けるもの**

| 種類 | 中身 |
| --- | --- |
| テキスト / ボタン | 文字と寄せ。ボタンは押したときの動作（今は「画面へ移動」のみ） |
| 画像 | エディタからアップロード（Storage の `Images/ui/` に保存）。キャンバスに画像ファイルをドラッグ＆ドロップしても置ける |
| 表示領域 | ゲームが中身を描く部分。エディタでは見本の中身が表示され、見た目の設定がそのまま反映される |
| 背景 | 画面ごとの色または画像（ガイドのウィンドウでは、後ろを暗くする色） |

- **表示領域の種類**: モンスター一覧、探索ログ、戦闘の 敵 / ログ / 味方 / コマンド / 結果、ガイドのウィンドウ など。

**カードのデザイン**（「カード: 戦闘のモンスター」「カード: 編成・一覧のモンスター」）
- モンスターのカードの中で、アイコン（図鑑の画像）・名前・レベル・ランク・HP / MP バー・ステータスダウンを好きな位置と大きさに置けます。テキストや画像の飾りも置けます。
- 「カードの枠」の大きさがカードの大きさになり、枠の見た目（背景色・背景画像・枠線など）がカードの見た目になります。全種族のカードに共通です。
  - 枠は中の部品に隠れて選びにくいので、何も選んでいないときに出る「カードの枠（背景）を編集する」ボタンから選べます。
- 戦闘のカードは戦闘画面で、編成・一覧のカードはモンスター画面・探索中の編成・合成画面で使われます。

**図鑑**（`/admin/species`、管理者のみ）
- 種族ごとに画像を選ぶ（またはドラッグ＆ドロップする）と、Storage の `Images/monsters/` にアップロードされ、`Monster_Species.image_path` に設定されます。
- 各カードの「特技」ボタンで、**最初から覚えている特技**（`Species_Skills`）を追加・削除・並べ替えできます。使用枠の合計が枠の数（サイズで決まる）を超えると保存できません。
  - 合成で特技を選び直していないモンスターは、すでに持っている個体にもすぐ反映されます。敵として出てくるモンスターもこの特技を使います。
- 管理画面の上部のメニュー（UIエディタ・エリア・図鑑・特技・状態異常・アイテム）から行き来できます。

**特技エディタ**（`/admin/skills`、管理者のみ）
- 特技の名前・説明・種類（攻撃 / 回復 / 効果のみ）・対象・使う側と受ける側のステータス・威力・命中率・消費 MP・使用枠・属性を編集できます。
- **追加効果**として、状態異常（`Status_Effects`）と付与率%を何個でも付けられます（`Skill_Effects`）。
- 特技を削除すると、覚えている種族・個体からも外れます。
- 保存は DB 関数 `save_skill` / `delete_skill` / `save_species_skills` で行い、管理者以外は呼べません。

**状態異常エディタ**（`/admin/status-effects`、管理者のみ）
- 状態異常の名前（重複不可）・説明・下げるステータス（攻撃 / 防御 / 賢さ / 素早さ）・下げる段階（1〜4）を編集できます。今の種類はステータスダウンだけです。
- 同じ画面で、**モンスターごとの耐性**（`Species_Status_Resistances`）を 弱点 / 普通 / 耐性 / 適応 / 無効 / 反射 から選べます。「普通」は行を保存しません。状態異常に「吸収」は使えません。
- その状態異常を付ける特技（と付与率）も表示します。特技に付けるのは特技エディタの「追加効果」です。
- 削除すると、特技の追加効果と種族の耐性からも外れます。保存は DB 関数 `save_status_effect` / `delete_status_effect`（管理者のみ）。
- 画面の上の **ステータスの上下のアイコン** で、攻撃・防御・賢さ・素早さ × ダウン・アップの 8 種類のアイコン画像を設定できます（`Status_Icons`。画像は Storage の `Images/icons/`）。画像がないものは、色付きの四角に「攻↓」などの仮のアイコンが出ます。
  - 戦闘のカードには、アイコンと段階の数字（2 段階以上のとき右下に出る）で表示します。アップとダウンは差し引きで 1 つにまとめます。
  - カーソルを合わせる（スマホは長押し）と「攻撃 2 段階ダウン」「攻撃 2 段階アップ（あと 2 ターン）」のように詳しく出ます。
  - アイコンの大きさは、UI エディタの「カード: 戦闘のモンスター」に置いた「ステータスの上下（アイコン）」の枠の高さに合わせます。

**アイテムエディタ**（`/admin/items`、管理者のみ）
- アイテムの名前・説明・画像・効果（種類と値）を編集できます。画像は選ぶかドラッグ＆ドロップすると Storage の `Images/items/` にアップロードされ、プレイヤーのアイテム画面にも出ます。
- 使える場所（戦闘中 / フィールド）は効果の種類で自動的に決まります（仲間になりやすくする → 戦闘中、控えの上限を増やす → フィールド、効果なし → 使えない）。
- **合成に使う**: ランクごとに、合成のときに消費するアイテムと個数を設定できます（`Ranks.fusion_item_id` / `fusion_item_quantity`）。1 ランクにつき 1 種類なので、他のアイテムが設定されていれば置き換わります。
- 手に入るエリア（落とし物・宝箱の候補）と、持っているプレイヤーの数も表示します。手に入る場所はエリアエディタで設定します。
- 削除すると、プレイヤーの所持品・エリアの候補・探索中の拾い物から消え、そのアイテムを使っていたランクの合成はアイテム不要になります。
- 保存は DB 関数 `save_item` / `delete_item`（管理者のみ）。

**見た目**（テキスト・ボタン・表示領域に共通）
- 文字サイズ・文字色・背景色・角の丸み・内側の余白・枠線（色と太さ）を設定できます。
- **背景画像**も設定できます。表示方法は「埋める / 収める / 伸ばす / **9 分割**」から選べます。
  - 9 分割は角を伸ばさずに辺と中央だけを伸ばす表示で、テキストウィンドウの枠の画像に向いています。角の大きさ（画像の px）を指定します。

**操作**
- ドラッグで移動、右下の四角でサイズ変更、矢印キーで微調整、Delete で削除、Ctrl+D で複製できます。
- 「保存」でゲームに反映されます。「初期配置に戻す」で、コードの初期配置に戻せます。

**データの保存先**
- `UI_Screens`（画面ごとの背景）と `UI_Elements`（要素。見た目は `props` に保存）。
- 保存されていない画面は、`src/lib/ui/types.ts` の初期配置で表示されます。

## ゲームデータの仕組み

### スキル（`Skills`）・モンスター図鑑（`Monster_Species`）
- **データの入力**: ダッシュボードの Table Editor で行います。アプリからは読むことしかできません。
- **画像**: Storage の `Images` バケット（公開）にアップロードし、そのファイルパス（例: `monsters/slime.png`）を `image_path` 列に入れます。
- **スキルの指定**: `skill_1`〜`skill_5` には `Skills` の `id` を入れます（Table Editor ではプルダウンで選べます）。
- **SQL で書くときの注意**: テーブル名に大文字が入っているので、`"Monster_Species"` のようにダブルクォートで囲みます（アプリの `supabase.from("Monster_Species")` ではそのままで OK）。
- **列を増やすときの注意**: Table Editor ではなく、`supabase/migrations/` に SQL を追加して変更してください。

### 所持モンスター（`Player_Monsters`）
| `party_slot` | 扱い |
| --- | --- |
| 1〜4 | バトルメンバー |
| 5〜8 | スタンバイメンバー |
| NULL | 控え |

- **控えの上限**: `profiles.box_capacity`（初期値 100）。超えるとDB側でエラーになります。
- **プレイヤーにできないこと**: `box_capacity` は書き換えられません。上限を上げるのはアイテム使用の処理を通してのみです。
- **編成の変更**: `supabase.rpc("move_monster", { p_monster_id, p_target_slot })` を呼びます。移動先に別のモンスターがいれば入れ替わり、`p_target_slot` に `null` を渡すと控えに移ります。
- **枠番号の定義**: `src/lib/game/party.ts` にあります。

### 属性・状態異常と耐性
| テーブル | 中身 |
| --- | --- |
| `Resistance_Levels` | 耐性の段階（弱点 2倍 / 普通 1倍 / 耐性 0.6倍 / 適応 0.2倍 / 無効 0倍 / 吸収 / 反射）。倍率はここで調整 |
| `Elements` | 属性の一覧。`Monster_Species.element_id`（1体に1つ）と `Skills.element_id`（空なら無属性）で参照 |
| `Element_Matchups` | 属性のすくみ（攻撃側の属性 → 防御側の属性 → 耐性段階） |
| `Species_Element_Resistances` | 種族ごとの属性耐性の上書き（すくみと違う耐性を持たせたいときだけ） |
| `Status_Effects` | 状態異常の一覧 |
| `Species_Status_Resistances` | 種族ごとの状態異常耐性 |

- 登録のない組み合わせはすべて「普通（等倍）」です。特徴のあるものだけ入力すれば OK です。
- 実際の耐性は DB 関数で求めます: `element_resistance(種族id, 攻撃の属性id)`（上書き → すくみ → 普通 の順）、`status_resistance(種族id, 状態異常id)`。
- 状態異常の耐性には「吸収」を設定できません（DB の制約でエラーになります）。

### 反射と「とばっちり」（`src/lib/game/hit.ts` の `resolveHit`）
1. 防御側の耐性で判定する
2. 防御側が **反射** → 攻撃側の耐性で判定する
3. 攻撃側も **反射** → **とばっちり**: 攻撃側を除く攻撃側パーティから 1 体が、**耐性を一段階下げて**判定を受ける
   - 段階の強さ: 反射 = 吸収 ＞ 無効 ＞ 適応 ＞ 耐性 ＞ 普通 ＞ 弱点（弱点はそれ以上下がらない）
   - 候補は反射・吸収を持たない（無効以下の）モンスター。その中で最も倍率が高くなる（攻撃側が最も不利になる）1 体が選ばれる。同じ倍率なら乱数
   - 候補がいなければ効果は霧散する

ダメージにも状態異常にも同じ流れで使えます（状態異常では `baseAmount` に付与率を渡すと、倍率をかけた付与率が返ります）。`npm test` でテストを実行できます。

### 育成（`src/lib/game/growth.ts`）
| 項目 | 仕様 |
| --- | --- |
| 必要経験値（Lv → Lv+1） | `floor(50 × 1.1^(Lv−1) × ランク係数)`。係数は `Ranks.exp_rate`（SS 2.0 / S 1.8 / A 1.6 / B 1.4 / C 1.2 / D 1.0 / E 0.8） |
| ステータス | `初期値 + floor((固定値 + 初期値 × 割合) × 49 × ((Lv−1)/49)^1.3)`（ただし 1 レベルごとに最低 +1）。序盤はなだらかに伸び、Lv50 で目安の値になって成長が止まる |
| 固定値・割合 | HP: 8 + 初期値の23% / MP: 初期値の18.4% / atk・def・int・spd: 3 + 初期値の22% |
| リミットポイント（LP） | Lv51 以降、1 レベルごとに +5。振ると HP +10、MP +5、その他 +1 |
| LP を振るときの消費 | `5 + 5 × floor(そのステータスに振った回数 / 10)` |
| レベル上限 | `Player_Monsters.level_cap`（初期値 99）。上限に達したら余った経験値は捨てる |

**Lv50 の目安**（LP を除く）

| ステータス | 初期値 → Lv50 |
| --- | --- |
| HP | 10〜50 → 514〜1005 |
| MP | 10〜50 → 100〜500 |
| atk・def・int・spd | 5〜30 → 205〜500 |

- atk〜spd の Lv50 での合計は、およそ `588 + 初期値の合計 × 11.8` です。
  - 初期値の合計を 35〜95 にすると、Lv50 で 1000〜1700 になります。

**実装について**
- **ステータスは保存しません**: 図鑑の初期値・レベル・LP を振った回数（`alloc_hp` など）から `statsAt()` で計算します。図鑑の値を調整すると、所持モンスターにも反映されます。
- **経験値の付与**: DB 関数 `grant_exp(モンスターid, 量)` を使います。サーバー側の処理専用で、プレイヤーからは呼べません。
- **LP を振る**: `supabase.rpc("allocate_limit_point", { p_monster_id, p_stat })` を呼びます。
- **式を変えるとき**: `growth.ts` とマイグレーションの SQL 関数の両方を直してください。

### モンスターの入手
**入手の共通処理**
- 探索・イベント・景品・交換・合成のどれで手に入れても、DB 関数 `grant_monster(プレイヤー, 種族, レベル, 入手経路)` を通します。サーバー側の処理専用で、プレイヤーからは呼べません。
- 控えに空きがあれば控えへ、なければ**預り所**（`Player_Monsters.in_storage = true`）へ送られます。
- 預り所のモンスターは編成できません。プレイヤーは次の関数で預り所を整理します。
  - `release_monster`: モンスターをリリースする（どこからでも可）
  - `withdraw_from_storage`: 預り所から控えへ引き取る（控えに空きが必要）

**戦闘後に仲間になる判定**（`src/lib/game/recruit.ts` の `resolveRecruit`）
- 確率は次のかけ算で決まります（上限 100%）。専用アイテムは 1 ターンに 1 回だけ使えます。
  - ランクの確率（`Ranks.recruit_rate`: E 20% / D 10% / C 5% / B 2% / A 1% / S 0.5% / SS 0.1%）
  - 同じ種族を今持っていれば × 0.5
  - 戦闘中にそのモンスターへ使った専用アイテムの倍率（複数なら掛け合わせ）
- 仲間になるのは 1 回の戦闘で 1 体だけです。複数当たったら確率が低い方、同じ確率ならランダムで決まります。
- ボスは仲間になりません。
- 仲間になるときのレベルは出会ったときのレベルです（最大 Lv50）。

### アイテム（`Items` / `Player_Items`）
| `effect_type` | 効果 | 使える場所 | 設定 |
| --- | --- | --- | --- |
| `none` | 効果なし（素材など） | — | — |
| `recruit_boost` | 敵 1 体の仲間になる確率を何倍にするか（その戦闘の間。ボスには使えない） | 戦闘中 | `effect_value` = 倍率 |
| `box_expand` | 控えの上限を増やす | アイテム画面（探索していないとき） | `effect_value` = 増やす数 |
| `heal_hp` | HP 回復（倒れたモンスターには効かない） | 戦闘中・探索のポーズ中 | `effect_value` = 量、`effect_mode` = `fixed`（固定値）/ `percent`（最大 HP の %）、`effect_target` = `one` / `all` |
| `heal_mp` | MP 回復 | 戦闘中・探索のポーズ中 | `heal_hp` と同じ |
| `stat_up` | ステータスアップ（1 段階 +20%、最大 4 段階。ダウンと打ち消し合う。決めたターン数で切れる） | 戦闘中 | `effect_stat`（atk / def / int / spd）、`effect_stages`（1〜4）、`effect_turns`（続くターン数）、`effect_target` |
| `cure` | 状態異常（ステータスダウン）をすべて治す | 戦闘中 | `effect_target` |
| `exp_boost` | その探索が終わるまで、戦闘で得る経験値が何倍か（重ねがけ不可） | 探索のポーズ中 | `effect_value` = 倍率 |

- 使える場所の列（`usable_in_battle` / `usable_in_explore` / `usable_in_field`）は、アイテムエディタが効果の種類から自動で決めます。
- ステータスアップの「ターン数」は、使ったターンを含みます（3 ターンなら、使ったターンと次の 2 ターン）。同じステータスに重ねて使うと、段階は足し算（最大 4）、残りターンは長い方になります。
- 戦闘中のアイテムは 1 ターンに 1 回までです。効果は、画面から送られた値ではなく、サーバーが DB のアイテムから決めます。
- **渡す・消費する**: `grant_item` / `consume_item` を使います（サーバー側専用）。
- **アイテム画面で使う**: プレイヤーが `supabase.rpc("use_field_item", { p_item_id })` を呼びます（`usable_in_field = true` のアイテムのみ）。
- **探索のポーズ中に使う**: 「アイテム」ボタンから。Edge Function の `explore_use_item` が回復量を計算し、DB 関数 `apply_expedition_item` で消費と反映を 1 つのトランザクションで行います。
- 管理者は **アイテムエディタ（`/admin/items`）** で画面から編集できます。

### 戦闘（`src/lib/game/battle.ts` / `battle-server.ts`）
**流れ**
- コマンドは 戦う／特技／アイテム／防御／交代／逃げる の 6 つです。
- **逃げる**は必ず成功し、その場で戦闘が終わります（ターンは進めません）。探索をあきらめることになり、その探索で拾ったアイテム・通貨は失われ、経験値ももらえません。チュートリアルでは逃げられません。
- 毎ターン、場の味方全員のコマンドを選んでからまとめて実行します。実行の順番は「交代・防御 → アイテム → それ以外（素早さ順）」です。
- 場の味方が倒れると、スタンバイ（枠の小さい順）が自動で入ります。8 体すべて倒れたら全滅です。
- アイテム（仲間になる確率アップ）はパーティ全体で 1 ターンに 1 回までで、ボスには使えません。

**ダメージ**
- 計算式は `(使い手の[attack_stat] × 威力/100 − 受け手の[defense_stat]/2) × 0.75〜1.25` です。そこに会心（5%、1.5 倍）、防御中（0.5 倍）、属性耐性（反射・とばっちりを含む）がかかり、最低でも 1 ダメージ入ります。
- 定数は `BATTLE` にまとめてあります。

**特技（`Skills`）**

| 列 | 中身 |
| --- | --- |
| `category` | attack（攻撃）／ heal（回復）／ support（効果のみ） |
| `attack_stat` / `defense_stat` | 威力・軽減に使うステータス（atk 以外も指定可） |
| `power` | 威力 |
| `mp_cost` | 消費 MP |
| `target` | 対象 |
| `accuracy` | 命中率 |
| `element_id` | 属性 |
| `slot_cost` | 覚えるのに使う特技の枠の数 |

- 管理者は **特技エディタ（`/admin/skills`）** で画面から編集できます。

**付与する効果**
- 特技が付与する効果は `Skill_Effects`（特技 × 状態異常 × 付与率%）に登録します。1 つの特技に複数の効果を付けられます。
- 今の状態異常はステータスダウンだけです（`Status_Effects.effect_type = stat_down`、`stat`、`stages`）。1 段階 20% 下がり、最大 4 段階まで。戦闘が終わるまで続きます。
- 管理者は **状態異常エディタ（`/admin/status-effects`）** で、状態異常と種族ごとの耐性を画面から編集できます。

**特技の枠**
- 図鑑の初期の特技は `Species_Skills`、個体ごとの特技（合成など）は `Monster_Skills` に、どちらも枠ごとの行で登録します。個体の特技が 1 つでもあれば、そちらが優先されます。
- 枠の数はサイズで決まり、`Size_Rules` で設定します。仮の値はサイズ 1 → 5 枠、2 → 6、3 → 7 で、登録のないサイズは 5 枠です。

**報酬**
- 敵 1 体の経験値は `25 × 1.08^(Lv−1) × ランク係数 × Monster_Species.exp_multiplier` です。
  - 必要経験値（1 レベルごとに 1.1 倍）とほぼ同じ割合で増えるので、近いレベルの敵 2 体と戦うと、Lv1 桁は 1〜2 回、Lv30 で 3 回弱、Lv50 で 4 回前後、Lv70 で 5 回前後でレベルが上がります（C ランクの味方 / E ランクの敵の場合）。
  - メタル系のように経験値の多い敵は、`exp_multiplier` を大きくします。
- 場に残った味方は、全員が敵の合計をそのまま受け取ります（人数で割らない）。生き残ったスタンバイは半分です。
- 定数は `src/lib/game/battle.ts` の `BATTLE.baseExp` / `BATTLE.expGrowth` です。

**演出**
- 1 ターンの結果を、行動ごと・効果ごとに順番に見せます。
  - 行動するモンスターのカードが光り、技の名前がふきだしで出ます。
  - ダメージは数値のポップアップ（会心は大きく黄色、弱点・耐性・反射なども表示）、カードが揺れて赤く光り、HP バーが減ります。
  - 回復は緑、MISS、ステータスダウン、倒れた、参戦、交代、防御も表示します。
- 戦闘の計算（`runTurn`）が、ログの文章と一緒に演出用の記録（`BattleState.events`: 誰が何をして、誰にどうなったか）を残し、画面はそれを再生します。
- 演出の速さ（ふつう / はやい / なし）はコマンド欄で選べ、ブラウザに保存されます。演出中は「演出をとばす」で飛ばせます。

**不正対策**
- 戦闘の状態は `Battles` に保存し、計算はすべてサーバーで行います。
- 同じターンを二重に送ると拒否されます。

### チュートリアルと最初のモンスター
**流れ**
1. 初回ログイン時は `/welcome` に案内され、「チュートリアルを遊ぶ」か「スキップする」かを選びます。どちらか選ぶまで、ほかの画面には行けません。
2. **遊ぶ場合**: チュートリアル用のエリアを、ガイドを読みながら探索します。初めての戦闘の直前に、最初のモンスターを 3 体の中から選びます。探索が終わるとチュートリアル完了です。
3. **スキップする場合**: 最初のモンスターを選ぶ画面だけが出ます。
4. チュートリアルは 1 回だけ遊べます。最初のモンスターも 1 回だけ選べます。

**データ（Table Editor で編集）**

| テーブル | 中身 |
| --- | --- |
| `Areas.is_tutorial` | チュートリアル用のエリア（1 つだけ。エリア一覧には出ない） |
| `Starter_Options` | 最初のモンスターの候補（種族・レベル・紹介文・並び順） |
| `Guide_Pages` | ガイドの文章。`key` がチュートリアルで出るタイミング（intro / explore / loot / starter / battle / recruit / party / finish）。`show_in_help` が true のものはヘルプにも出る |

**進み具合の記録**: `profiles.tutorial_state`（pending / in_progress / completed / skipped）と `profiles.starter_chosen` に記録します。プレイヤーが自分で変えることはできません。

### 合成（`src/lib/game/fusion.ts` / `fusion-server.ts`）
**親と子**
- 親は Lv10 以上の 2 体です。パーティ・控え・預り所のどこにいてもよく、同じ種族どうしでも合成できます。
- 合成すると親はいなくなり、Lv1 の子が生まれます。

**子の候補**
- 属性が親のどちらかと同じで、ランクが親の低い方とちょうど同じ図鑑のモンスターです。
  - 親に属性なしがいれば、属性なしのモンスターも候補になります。
  - `Monster_Species.fusion_selectable = false` の種族は、通常の合成では候補に出ません。
- **ランクアップ**: 親が同じランクで、レベル合計が `Ranks.fusion_rankup_level_sum` 以上なら、1 つ上のランクも候補になります（同じランクも選べます）。今の値は E→D 30、D→C 35、C→B 40、B→A 50、A→S 60、S→SS 70 です。
- **特別な組み合わせ**: `Fusion_Recipes`（種族 A ＋ 種族 B → 子。親の順番は問わない）に登録すると、その子も候補になります。`fusion_selectable` が false の種族も生まれます。

**特技**
- 両親の特技から好きなものを選べます。選ばなければ、図鑑の初期の特技になります。
- 使用枠（`Skills.slot_cost`、基本は 1）の合計が、子の枠の数まで選べます。

**ボーナス（親からは引き継がない）**

| 種類 | 中身 |
| --- | --- |
| 成長ボーナス | 両親の 攻撃・防御・賢さ・素早さ のうち最も高い項目の、Lv50 までの成長量が 2 割増（`growth_bonus`） |
| LP ボーナス | 両親が LP で上げた分の 3 割を、子のステータスに足す（`stat_bonus`） |

**費用**: `Ranks.fusion_item_id` / `fusion_item_quantity` に、そのランクの子を作るのに必要なアイテムを設定できます。設定しなければ無料です。アイテムエディタの「合成に使う」から設定できます。

**探索中の制限**: 探索中は合成できません。

### 探索中にできること
- 探索中は、探索の画面から離れられません（ほかの画面を開くと探索の画面に戻ります）。
- できるのは、探索の操作・戦闘・編成の入れ替え・リリースです。編成とリリースは、探索中にポーズして「編成」から行います。
- LP の振り分け、フィールドでのアイテム使用、合成は、探索中はサーバー側でも拒否されます。

### 通貨（`Currencies` / `Player_Currencies`）
- 基本通貨は**ペリーカ（P）**です（`code = perica`）。通貨は `Currencies` に行を足せば増やせます。
- 渡す・使うときは `grant_currency` / `spend_currency` を使います（サーバー側専用）。

### 探索（`src/lib/game/explore.ts` / `expedition.ts`）
**エリアの設定**
- 管理者は **エリアエディタ（`/admin/areas`）** で、下の表の内容をまとめて編集できます。
  - **マス**: 色の帯で表示。クリックで確率をスライダー調整、ドラッグで並べ替え、複製・削除・全マスに適用。
  - **出現モンスター・落とし物・宝箱・ボス**: プルダウンで選び、出やすさから確率（%）を自動計算。
  - **1 回の探索の目安**: 戦闘・落とし物・宝箱の回数を表示。足りない設定（モンスターのマスがあるのに出現モンスターがない、など）は警告し、保存できない。
  - **保存**: DB 関数 `save_area` でまとめて行い、エラーがあればすべて取り消す。探索の記録があるエリアは削除できない（`delete_area`。「探索できる」をオフにする）。
- Table Editor で直接入力することもできます。

| テーブル | 中身 |
| --- | --- |
| `Areas` | エリア。クリア報酬（通貨と額）、通常戦闘の敵の数（1〜3） |
| `Area_Squares` | マス（1 から順番に）。各マスでモンスター・落とし物・宝箱・選択イベントが起こる確率（%）。合計 100 に満たない分は「何も起きない」 |
| `Area_Encounters` | 出現するモンスター。重み（出やすさの比率）とレベルの範囲 |
| `Area_Loot` | 落とし物（`source = field`）と宝箱（`source = chest`）の候補。アイテムか通貨のどちらか、重み、個数の範囲 |
| `Area_Bosses` | ボス（最大 3 体）。仲間にはならない |

**進み方**
1. 全マスを進むとボス戦です。勝てばクリアで、拾ったものとクリア報酬を受け取ります。
2. 途中で引き返すと、拾ったものは受け取れますが、クリア報酬はもらえません。
3. 全滅すると、その探索で拾ったアイテム・通貨は消えます。仲間になったモンスターは残ります。
4. 戦闘から逃げると、探索をあきらめます（`Expeditions.status = abandoned`、`Battles.status = fled`）。全滅と同じく拾ったものは消え、仲間になったモンスターは残ります。

**仕組み**
- 抽選はすべて Edge Function `game` で行い、1 マスごとに `Expeditions`（進行状況と記録）へ保存します。
- 同じマスを二重に処理しようとすると拒否されます。
- 1 人が同時に進められる探索は 1 つだけです。
- **戦闘**: モンスターのマスとボスで始まります（下の「戦闘」を参照）。探索中、HP・MP は戦闘をまたいで持ち越し、探索が終わると全回復します。
- **まだの部分**: 選択イベントは内容が決まるまで「何も起きない」扱いです。
- **結合テスト**: ローカルの Supabase を起動して、次のように実行します。
  `TEST_SUPABASE_URL=http://127.0.0.1:54321 TEST_SUPABASE_SERVICE_ROLE_KEY=<ローカルの service_role key> npx vitest run integration`

## 開発の始め方（クラウドの Supabase を使う）

必要なもの: Node.js 20 以上（Docker は不要）

### 1. Supabase のプロジェクトを作る

1. https://supabase.com で新しいプロジェクトを作成
2. ダッシュボードの **SQL Editor** を開き、`supabase/migrations/` 内の SQL ファイルを**ファイル名の順に**（古い順に）1つずつ貼り付けて実行
3. 開発中は **Authentication > Sign In / Providers > Email** の「Confirm email」をオフにしておくと、登録後すぐログインできます

### 2. 接続情報を設定する

`.env.local` はリポジトリに含まれていません（秘密情報を含むため `.gitignore` で除外）。ひな形からコピーして作ります。

```bash
cp .env.example .env.local
```

`.env.local` に次の値を設定します。

| 変数 | 値の場所 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | プロジェクト URL。`https://<project-ref>.supabase.co` の形で、**末尾に `/rest/v1` などを付けない**（付けると「Invalid path specified in request URL」で失敗します） |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings > API Keys の **Publishable key**（`sb_publishable_...`）または旧形式の **anon key** |

> `secret` / `service_role` キーは絶対に入れないでください（ブラウザに公開されます）。

### 3. 起動する

```bash
npm install
npm run dev
```

http://localhost:3000 を開き、「新規登録」でアカウントを作成します。
`.env.local` を書き換えたら `npm run dev` を再起動してください。
探索・戦闘・合成は、クラウドの Supabase にデプロイ済みの Edge Function `game` を使います。

### Edge Function（ゲームの処理）を変えたとき

`src/edge/` や `src/lib/game/` のサーバー側の処理（`*-server.ts`・`expedition.ts`・`tutorial.ts` など）を変えたら、Edge Function をデプロイし直します。

**自動（GitHub Actions）**: `.github/workflows/deploy-edge-function.yml` が、ゲームの処理に関係するファイルが変わってプッシュされたときに、テスト → まとめる → デプロイ まで自動で行います。Actions タブの「Edge Function をデプロイ」から手動でも動かせます。

最初に 1 回だけ設定が必要です。
1. https://supabase.com/dashboard/account/tokens で **アクセストークン**を作る（名前は「GitHub Actions」など）
2. GitHub のリポジトリの **Settings → Secrets and variables → Actions → New repository secret** で、名前 `SUPABASE_ACCESS_TOKEN`、値にそのトークンを入れて保存する
- 別の Supabase のプロジェクトを使うときは、ワークフローの `SUPABASE_PROJECT_REF` を書き換えます。

**手動（自分の PC から）**:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npm run edge:deploy
```

- `npm run edge:build` で `src/edge/game.ts` から `supabase/functions/game/index.js` を作り、`supabase functions deploy game` で反映します。
- 本人確認は関数の中で行うので、JWT の確認は切ってあります（`supabase/config.toml` の `[functions.game] verify_jwt = false`）。

### DB スキーマを変更するとき

新しい SQL を `supabase/migrations/` に `YYYYMMDDHHMMSS_説明.sql` の形式で追加し、SQL Editor で実行します。

Supabase CLI を使うと、SQL Editor に貼り付ける代わりにコマンドで反映できます（任意）:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>   # project-ref はダッシュボード URL の英数字部分
npx supabase db push                            # 未反映のマイグレーションを適用
npx supabase gen types typescript --linked > src/lib/supabase/database.types.ts   # 型定義を生成
```

## Cloudflare で公開する

`npm run build` で書き出した静的なファイル（`out/`）を、Cloudflare Workers の静的配信で配ります。プログラムは動かさないので、無料プランの CPU 時間の制限（1 リクエスト 10 ミリ秒）にかかりません。設定は `wrangler.jsonc` にあります。

### GitHub と連携して自動で公開する（Workers Builds）
Worker の **Settings → Build** で次のようにします。
- ビルドコマンド: `npm run build`
- デプロイコマンド: `npx wrangler deploy`
- ビルド変数は不要です（Supabase の URL と publishable key は `.env.production` に書いてあります。別の Supabase を使うときは書き換える）。
- **Settings → Variables and Secrets** の変数・シークレットも不要です（`SUPABASE_SERVICE_ROLE_KEY` は Cloudflare には置かない）。

以降はプッシュするたびに自動で公開されます。

### 自分の PC から公開する
```bash
npx wrangler login
npm run deploy
```
- `.env.local` があると、そちらの値が優先されます。クラウドの Supabase の値になっていることを確認してください。

### 公開の前に確認すること
- Edge Function `game` がクラウドの Supabase にデプロイされている（上の「Edge Function を変えたとき」）
- Supabase の **Authentication → URL Configuration** の Site URL を、公開した URL（`https://...workers.dev` や独自ドメイン）にする
- Supabase の **Authentication → Sign In / Providers** で「Allow anonymous sign-ins」がオンになっている（ゲストプレイ用）
- 公開前のセキュリティ強化（CAPTCHA、メール確認、漏えいパスワードの検知、管理者の MFA など）は保留中の項目です

### 公開前にローカルで試す
```bash
npm run build
npx wrangler dev
```
http://localhost:8787 で、Cloudflare と同じ配り方で開けます。

## （任意）ローカルの Supabase を使う

Docker Desktop を起動した状態で:

```bash
npm run db:start   # ローカル Supabase を起動。表示される API URL と anon key を .env.local に設定
npm run functions:serve   # Edge Function「game」をローカルで動かす（別のターミナルで）
npm run db:reset   # マイグレーションを適用し直す（データは消えます）
npm run db:types   # 型定義を生成
npm run db:stop    # 停止
```

Supabase Studio（DB 管理画面）: http://127.0.0.1:54323
