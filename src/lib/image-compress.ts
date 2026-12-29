/**
 * 画像の軽量化（ブラウザの中で行う）。
 * 長い辺を maxSide 以下に縮め、WebP（透明もそのまま）にする。小さくならなければ元のまま使う。
 * GIF（動く画像）・SVG はそのまま
 */

/** 使う場所ごとの、長い辺の上限（px）。表示の大きさ × 高精細な画面でも粗く見えない程度 */
export const IMAGE_MAX_SIDE = {
  monsters: 512,
  portraits: 1024,
  items: 256,
  equipments: 256,
  icons: 256,
  slots: 256,
  events: 1280,
  ui: 1920,
  wiki: 1280,
} as const;
export type ImageFolder = keyof typeof IMAGE_MAX_SIDE;

/** 画像のパスから、使う場所（フォルダ）の上限を決める（わからなければ 1024） */
export function maxSideOfPath(path: string): number {
  const folder = path.split("/")[0] as ImageFolder;
  return IMAGE_MAX_SIDE[folder] ?? 1024;
}

export type Compressed = {
  blob: Blob;
  type: string;
  ext: string;
  width: number;
  height: number;
  changed: boolean;
};

const extOf = (type: string, name = "") =>
  type === "image/webp"
    ? "webp"
    : type === "image/jpeg"
      ? "jpg"
      : type === "image/png"
        ? "png"
        : name.split(".").pop()?.toLowerCase() || "png";

export async function compressImage(
  file: Blob & { name?: string },
  maxSide: number,
  quality = 0.85,
): Promise<Compressed> {
  const original: Compressed = {
    blob: file,
    type: file.type,
    ext: extOf(file.type, file.name),
    width: 0,
    height: 0,
    changed: false,
  };
  if (
    !file.type.startsWith("image/") ||
    file.type === "image/gif" ||
    file.type === "image/svg+xml"
  )
    return original;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return original;
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", quality),
  );
  // WebP で書き出せないブラウザ（PNG になってしまう）や、小さくならないときは元のまま
  if (!blob || blob.type !== "image/webp" || blob.size >= file.size)
    return { ...original, width, height };
  return {
    blob,
    type: "image/webp",
    ext: "webp",
    width,
    height,
    changed: true,
  };
}
