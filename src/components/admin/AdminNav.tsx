import Link from "next/link";

/** 管理者用の画面のメニュー */
export function AdminNav({ current }: { current: "ui" | "species" | "areas" | "events" | "skills" | "status" | "items" | "sizes" | "ranks" | "equipments" | "shop" | "fusion" | "skillTypes" | "scenes" | "arena" | "battle" | "blackMarket" | "images" | "elements" | "wikiEditors" | "help" }) {
  const items = [
    { key: "ui", href: "/admin/ui", label: "UIエディタ" },
    { key: "areas", href: "/admin/areas", label: "エリア" },
    { key: "events", href: "/admin/events", label: "イベント" },
    { key: "species", href: "/admin/species", label: "図鑑" },
    { key: "fusion", href: "/admin/fusion", label: "合成" },
    { key: "scenes", href: "/admin/scenes", label: "シーン" },
    { key: "skills", href: "/admin/skills", label: "特技" },
    { key: "skillTypes", href: "/admin/skill-types", label: "特技のタイプ" },
    { key: "elements", href: "/admin/elements", label: "属性" },
    { key: "status", href: "/admin/status-effects", label: "状態異常" },
    { key: "items", href: "/admin/items", label: "アイテム" },
    { key: "equipments", href: "/admin/equipments", label: "装備" },
    { key: "shop", href: "/admin/shop", label: "ショップ" },
    { key: "blackMarket", href: "/admin/black-market", label: "闇市" },
    { key: "arena", href: "/admin/arena", label: "闘技場" },
    { key: "sizes", href: "/admin/sizes", label: "サイズ" },
    { key: "ranks", href: "/admin/ranks", label: "ランク" },
    { key: "battle", href: "/admin/battle", label: "戦闘" },
    { key: "images", href: "/admin/images", label: "画像" },
    { key: "help", href: "/admin/help", label: "ヘルプ" },
    { key: "wikiEditors", href: "/admin/wiki-editors", label: "攻略の編集者" },
  ] as const;
  return (
    <nav className="flex shrink-0 items-center gap-3 whitespace-nowrap text-sm">
      <Link href="/" className="underline">
        ← ゲームへ
      </Link>
      {items.map((i) =>
        i.key === current ? (
          <span key={i.key} className="font-bold">
            {i.label}
          </span>
        ) : (
          <Link key={i.key} href={i.href} className="underline">
            {i.label}
          </Link>
        ),
      )}
    </nav>
  );
}
