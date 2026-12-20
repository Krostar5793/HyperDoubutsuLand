import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ハイパーどうぶつランド",
  description: "モンスター育成RPG",
  // iPhone・iPad で「ホーム画面に追加」したときの名前・アイコンと、アドレスバーなしで開く設定
  appleWebApp: { capable: true, title: "どうぶつランド", statusBarStyle: "black-translucent" },
  icons: { apple: "/apple-touch-icon.png" },
  // 古い iPhone・iPad 向け（新しい名前の mobile-web-app-capable は appleWebApp が出す）
  other: { "apple-mobile-web-app-capable": "yes" },
};

// 画面の端（ノッチ・角の丸み）まで使う。ゲームの画面は Stage が安全な範囲に収める
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
