// Edge Function「game」を 1 つの JS ファイルにまとめる（Deno で動かすため）
//   入口: src/edge/game.ts → 出力: supabase/functions/game/index.js
// @supabase/supabase-js はまとめずに、Deno の npm: 指定子で読み込む
//   --bundle-deps を付けると supabase-js もまとめる（npm に繋がらない環境でローカル実行するとき用）
import { build } from "esbuild";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const supabaseVersion = require("@supabase/supabase-js/package.json").version;
const bundleDeps = process.argv.includes("--bundle-deps");

await build({
  entryPoints: [path.join(root, "src/edge/game.ts")],
  outfile: path.join(root, "supabase/functions/game/index.js"),
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  legalComments: "none",
  charset: "utf8",
  banner: { js: "// このファイルは npm run edge:build で作られます。直接編集しないでください（元は src/edge/）" },
  alias: {
    "@": path.join(root, "src"),
    "server-only": path.join(root, "src/test/empty.ts"),
    ...(bundleDeps ? {} : { "@supabase/supabase-js": `npm:@supabase/supabase-js@${supabaseVersion}` }),
  },
  ...(bundleDeps ? { platform: "browser", mainFields: ["module", "main"] } : {}),
  external: ["npm:*"],
  logLevel: "info",
});
