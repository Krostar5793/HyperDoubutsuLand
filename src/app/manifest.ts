import type { MetadataRoute } from "next";

// 静的に書き出す（/manifest.webmanifest）
export const dynamic = "force-static";

/**
 * ホーム画面に追加したときの設定（Android など。iPhone・iPad は layout.tsx の appleWebApp と apple-touch-icon）。
 * アイコンは public/ の画像（scripts/make-app-icons.py で作る）
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ハイパーどうぶつランド",
    short_name: "どうぶつランド",
    description: "モンスター育成RPG",
    start_url: "/",
    scope: "/",
    // 全画面（アドレスバーも通知の帯も出さない）。対応していない端末では standalone になる
    display: "fullscreen",
    orientation: "landscape",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
