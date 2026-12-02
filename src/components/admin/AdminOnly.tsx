import Link from "next/link";

export function AdminOnly() {
  return (
    <main className="p-8">
      <p>この画面は管理者だけが使えます。</p>
      <Link href="/" className="underline">
        ホームへ
      </Link>
    </main>
  );
}
