import type { NextConfig } from "next";

/**
 * 静的なファイル（HTML・JS・画像）だけを書き出す（`npm run build` → out/）。
 * サーバーでは何も動かさず、データの読み書きは Supabase（DB 関数・Edge Function）で行う。
 */
const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
