/**
 * UI エディタの型と、画面ごとの初期配置。
 * 画面は STAGE（1280×720、横向き 16:9）の座標で配置する。
 */

export const STAGE = { width: 1280, height: 720 } as const;

/** 画面の中で、コードが中身を描く領域（モンスター一覧など） */
export const WIDGETS = {
  status_bar: "ステータスバー（所持金・名前）",
  home_menu: "ホームのメニュー",
  scroll_area: "スクロール領域",
  monster_board: "モンスター編成",
  monster_detail: "モンスター詳細",
  area_list: "エリア一覧",
  expedition_runner: "探索の進行",
  item_list: "所持品",
  help: "ヘルプ",
  fusion_lab: "合成",
  arena_lobby: "闘技場",
  shop_counter: "ショップ",
  black_market_counter: "闇市",
  event_page: "イベント",
  forge_workshop: "鍛冶工房",
  dex: "図鑑",
  house: "マイハウス",
  account: "アカウント",
  battle_enemies: "戦闘: 敵",
  battle_log: "戦闘: ログ",
  battle_allies: "戦闘: 味方",
  battle_commands: "戦闘: コマンド",
  battle_result: "戦闘: 結果",
  guide_window: "ガイドのウィンドウ",
  card_frame: "カードの枠（大きさ・見た目）",
  card_icon: "アイコン（図鑑の画像）",
  card_name: "名前",
  card_level: "レベル",
  card_rank: "ランク",
  card_hp: "HP バー",
  card_mp: "MP バー",
  card_downs: "ステータスの上下（アイコン）",
} as const;
export type WidgetKind = keyof typeof WIDGETS;

/**
 * 編集できる画面
 *   page   : 通常の画面（ステータスバー・メニュー・中身の表示領域）
 *   overlay: ほかの画面に重ねて出す画面（戦闘・ガイドのウィンドウ）
 *   card   : カードのデザイン（モンスターのカード）。「カードの枠」の大きさがカードの大きさになる
 *   widgets: その画面に置ける表示領域
 */
export const SCREENS = {
  home: { name: "ホーム", path: "/", kind: "page", widgets: ["status_bar", "home_menu"] },
  monsters: { name: "モンスター", path: "/monsters", kind: "page", widgets: ["status_bar", "monster_board"] },
  monster_detail: { name: "モンスター詳細", path: null, kind: "page", widgets: ["status_bar", "monster_detail"] },
  explore: { name: "探索（エリア選択）", path: "/explore", kind: "page", widgets: ["status_bar", "area_list"] },
  explore_run: { name: "探索中", path: null, kind: "page", widgets: ["status_bar", "expedition_runner"] },
  items: { name: "アイテム", path: "/items", kind: "page", widgets: ["status_bar", "item_list"] },
  fusion: { name: "合成", path: "/fusion", kind: "page", widgets: ["status_bar", "fusion_lab"] },
  arena: { name: "闘技場", path: "/arena", kind: "page", widgets: ["status_bar", "arena_lobby"] },
  shop: { name: "ショップ", path: "/shop", kind: "page", widgets: ["status_bar", "shop_counter"] },
  black_market: { name: "闇市", path: "/black-market", kind: "page", widgets: ["status_bar", "black_market_counter"] },
  forge: { name: "鍛冶工房", path: "/forge", kind: "page", widgets: ["status_bar", "forge_workshop"] },
  dex: { name: "図鑑", path: "/dex", kind: "page", widgets: ["status_bar", "dex"] },
  house: { name: "マイハウス", path: "/house", kind: "page", widgets: ["status_bar", "house"] },
  help: { name: "ヘルプ", path: "/help", kind: "page", widgets: ["status_bar", "help"] },
  event: { name: "イベント", path: null, kind: "page", widgets: ["status_bar", "event_page"] },
  account: { name: "アカウント", path: "/account", kind: "page", widgets: ["status_bar", "account"] },
  battle: {
    name: "戦闘",
    path: null,
    kind: "overlay",
    widgets: ["battle_enemies", "battle_log", "battle_allies", "battle_commands", "battle_result"],
  },
  guide_window: { name: "ガイドのウィンドウ", path: null, kind: "overlay", widgets: ["guide_window"] },
  card_battle: {
    name: "カード: 戦闘のモンスター",
    path: null,
    kind: "card",
    widgets: ["card_frame", "card_icon", "card_name", "card_level", "card_rank", "card_hp", "card_mp", "card_downs"],
  },
  card_monster: {
    name: "カード: 編成・一覧のモンスター",
    path: null,
    kind: "card",
    widgets: ["card_frame", "card_icon", "card_name", "card_level", "card_rank"],
  },
} as const satisfies Record<
  string,
  { name: string; path: string | null; kind: "page" | "overlay" | "card"; widgets: readonly WidgetKind[] }
>;
export type ScreenKey = keyof typeof SCREENS;

/**
 * スクロール領域: 横幅に収まり、上端より下に置いたボタン・テキスト・画像は、この枠の中でスクロールする
 * （下にはみ出して置いてよい。ボタンを大きくしても、はみ出した分はスクロールで押せる）。
 * 通常の画面ならどこにでも、いくつでも置ける
 */
export const SCROLL_AREA: WidgetKind = "scroll_area";
export const isScrollArea = (e: UiElement) => e.type === "widget" && e.props.widget === SCROLL_AREA;

/** スクロール領域ごとの中身（領域の id → 中の要素）。どの領域にも入らない要素は入れない */
export function scrollMembers(elements: UiElement[]): Map<string, UiElement[]> {
  const areas = elements.filter(isScrollArea);
  const result = new Map<string, UiElement[]>(areas.map((a) => [a.id, []]));
  if (!areas.length) return result;
  for (const e of elements) {
    if (e.type === "widget") continue;
    // 重なっているときは、上端がいちばん下（内側）の領域に入れる
    const area = areas
      .filter((a) => e.x >= a.x && e.x + e.width <= a.x + a.width && e.y >= a.y)
      .sort((a, b) => b.y - a.y)[0];
    if (area) result.get(area.id)!.push(e);
  }
  return result;
}

/** 通常の画面の、中身を描く表示領域 */
export const mainWidgetOf = (key: ScreenKey): WidgetKind => SCREENS[key].widgets[SCREENS[key].widgets.length - 1];

/** ボタンを押したときの動作（今は画面移動のみ。ダイアログなどは今後追加） */
export type ButtonAction = { type: "none" } | { type: "navigate"; to: string };

export type ElementProps = {
  /** text / button の文字 */
  text?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  borderRadius?: number;
  bold?: boolean;
  align?: "left" | "center" | "right";
  /** image の画像、または text / button / widget の背景画像（Images バケット内のパス） */
  imagePath?: string;
  /** 画像の収め方 */
  fit?: "contain" | "cover" | "fill";
  /**
   * 背景画像を 9 分割で表示するときの、角の大きさ（px）。0 なら分割しない。
   * ウィンドウの枠の画像を、角を伸ばさずに好きな大きさにできる
   */
  imageSlice?: number;
  /** 内側の余白（px） */
  padding?: number;
  /** 枠線 */
  borderColor?: string;
  borderWidth?: number;
  /** button の動作 */
  action?: ButtonAction;
  /** widget の種類 */
  widget?: WidgetKind;
};

export type UiElement = {
  /** 編集画面での識別用（保存時には使わない） */
  id: string;
  type: "image" | "text" | "button" | "widget";
  x: number;
  y: number;
  width: number;
  height: number;
  z_index: number;
  props: ElementProps;
};

export type ScreenLayout = {
  key: ScreenKey;
  backgroundColor: string | null;
  backgroundImagePath: string | null;
  elements: UiElement[];
  /** true ならコードの初期配置（DB に保存されていない） */
  isDefault: boolean;
};

const NAV: { label: string; to: string }[] = [
  { label: "ホーム", to: "/" },
  { label: "モンスター", to: "/monsters" },
  { label: "探索", to: "/explore" },
  { label: "アイテム", to: "/items" },
  { label: "合成", to: "/fusion" },
  { label: "闘技場", to: "/arena" },
  { label: "ショップ", to: "/shop" },
  { label: "闇市", to: "/black-market" },
  { label: "鍛冶工房", to: "/forge" },
  { label: "マイハウス", to: "/house" },
  { label: "図鑑", to: "/dex" },
  { label: "ヘルプ", to: "/help" },
  { label: "攻略", to: "/wiki" },
];

const widget = (id: string, w: WidgetKind, x: number, y: number, width: number, height: number, z = 1, props: ElementProps = {}): UiElement => ({
  id,
  type: "widget",
  x,
  y,
  width,
  height,
  z_index: z,
  props: { widget: w, ...props },
});

/** 戦闘の領域の初期の見た目（枠つきのパネル） */
const PANEL: ElementProps = { borderRadius: 12, padding: 8 };

/** カードの大きさ（「カードの枠」の幅・高さ。なければ初期値） */
export function cardSize(layout: ScreenLayout): { width: number; height: number } {
  const frame = layout.elements.find((e) => e.type === "widget" && e.props.widget === "card_frame");
  return frame ? { width: frame.width, height: frame.height } : { width: 210, height: 100 };
}

/** 初期配置 */
export function defaultLayout(key: ScreenKey): ScreenLayout {
  const base = { key, backgroundImagePath: null, isDefault: true };

  if (key === "card_battle") {
    return {
      ...base,
      backgroundColor: null,
      elements: [
        widget("frame", "card_frame", 0, 0, 210, 100, 0, {
          backgroundColor: "rgba(255, 255, 255, 0.75)",
          borderRadius: 8,
          borderColor: "#d4d4d4",
          borderWidth: 1,
        }),
        widget("icon", "card_icon", 6, 6, 40, 40, 1),
        widget("name", "card_name", 52, 6, 112, 22, 1, { fontSize: 14, bold: true, align: "left" }),
        widget("level", "card_level", 166, 6, 38, 22, 1, { fontSize: 12, align: "right" }),
        widget("hp", "card_hp", 52, 32, 152, 14, 1, { fontSize: 11 }),
        widget("mp", "card_mp", 52, 50, 152, 14, 1, { fontSize: 11 }),
        widget("downs", "card_downs", 6, 72, 198, 20, 1, { fontSize: 11, color: "#dc2626", align: "left" }),
      ],
    };
  }

  if (key === "card_monster") {
    return {
      ...base,
      backgroundColor: null,
      elements: [
        widget("frame", "card_frame", 0, 0, 232, 64, 0, { borderRadius: 12, borderColor: "#d4d4d4", borderWidth: 1 }),
        widget("icon", "card_icon", 8, 8, 48, 48, 1),
        widget("name", "card_name", 64, 8, 160, 24, 1, { fontSize: 16, bold: true, align: "left" }),
        widget("level", "card_level", 64, 34, 56, 20, 1, { fontSize: 12, align: "left" }),
        widget("rank", "card_rank", 120, 34, 100, 20, 1, { fontSize: 12, align: "left" }),
      ],
    };
  }

  if (key === "battle") {
    return {
      ...base,
      backgroundColor: null,
      elements: [
        widget("enemies", "battle_enemies", 24, 24, 900, 150, 1, PANEL),
        widget("log", "battle_log", 24, 190, 900, 330, 1, { ...PANEL, borderColor: "#d4d4d4", borderWidth: 1 }),
        widget("allies", "battle_allies", 24, 536, 900, 160, 1, PANEL),
        widget("commands", "battle_commands", 944, 24, 312, 672, 1, { ...PANEL, padding: 12, borderColor: "#d4d4d4", borderWidth: 1 }),
        widget("result", "battle_result", 240, 250, 800, 220, 20, {
          ...PANEL,
          padding: 20,
          backgroundColor: "#ffffff",
          color: "#171717",
          borderColor: "#059669",
          borderWidth: 2,
        }),
      ],
    };
  }

  if (key === "guide_window") {
    return {
      ...base,
      // ウィンドウの後ろを暗くする色
      backgroundColor: "rgba(0, 0, 0, 0.45)",
      elements: [
        widget("guide", "guide_window", 140, 430, 1000, 260, 1, {
          backgroundColor: "#ffffff",
          color: "#171717",
          borderRadius: 16,
          padding: 24,
          fontSize: 22,
          borderColor: "#059669",
          borderWidth: 3,
        }),
      ],
    };
  }

  return {
    ...base,
    backgroundColor: null,
    elements: [
      widget("status", "status_bar", 0, 0, 1280, 64, 10),
      // 左のメニュー。ボタンを大きくしてはみ出しても、スクロールで押せる
      widget("scroll", "scroll_area", 8, 72, 192, 640, 0),
      ...NAV.map((n, i): UiElement => ({
        id: `nav-${i}`,
        type: "button",
        x: 16,
        y: 80 + i * 48,
        width: 176,
        height: 42,
        z_index: 5,
        props: {
          text: n.label,
          fontSize: 20,
          bold: true,
          color: "#ffffff",
          backgroundColor: "#059669",
          borderRadius: 12,
          align: "center",
          action: { type: "navigate", to: n.to },
        },
      })),
      widget("main", mainWidgetOf(key), 212, 80, 1052, 624, 1),
    ],
  };
}

/** 画面移動のボタンで選べる移動先 */
export const NAVIGATION_TARGETS = [
  ...Object.values(SCREENS)
    .filter((s) => s.path !== null)
    .map((s) => ({ label: s.name, to: s.path as string })),
  // 攻略サイトはゲームの画面ではない（UI エディタで並べる画面ではない）が、ボタンで移動できるようにする
  { label: "攻略", to: "/wiki" },
];
