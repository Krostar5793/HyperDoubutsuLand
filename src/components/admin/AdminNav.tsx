import Link from "next/link";

/** 管理者用の画面のメニュー */
export function AdminNav({ current }: { current: "ui" | "species" | "areas" }) {
  const items = [
    { key: "ui", href: "/admin/ui", label: "UIエディタ" },
    { key: "areas", href: "/admin/areas", label: "エリア" },
    { key: "species", href: "/admin/species", label: "図鑑の画像" },
  ] as const;
  return (
    <nav className="flex items-center gap-3 text-sm">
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
