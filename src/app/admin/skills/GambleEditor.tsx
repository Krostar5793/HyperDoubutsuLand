"use client";

import { useState, useTransition } from "react";
import { NumberInput } from "@/components/NumberInput";
import { gambleOutcomes, type GambleSpec } from "@/lib/game/gamble";
import { saveSlotSymbolsAction } from "./actions";
import { publicImageUrl } from "@/lib/game/storage";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";

/** ダイス・スロットの設定（Skill_Gamble） */
export type GamblePayload = {
  /** power_rate・chance_rate: 出た特技の威力・付与率（%）。locked: プレイヤーのダイスの表で変えられない */
  faces: { face: number; weight: number; skill_id: number | null; power_rate?: number; chance_rate?: number; locked?: boolean }[];
  /** power_rate・chance_rate: この絵柄が揃ったときの威力・付与率（%。「揃ったとき」の % にさらに掛ける） */
  symbols: { symbol_id: number; count: number; skill_id: number | null; power_rate?: number; chance_rate?: number }[];
  miss: { skill_id: number; weight: number }[];
};
export type SlotSymbolRow = { id: number; name: string; label: string; color: string | null; image_path?: string | null };

/** 絵柄の見た目（画像があれば画像、なければ文字） */
export function SymbolFace({ s, size = 24 }: { s: Pick<SlotSymbolRow, "label" | "color" | "image_path"> | undefined; size?: number }) {
  if (s?.image_path)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={publicImageUrl(s.image_path)!} alt={s.label} className="inline-block object-contain align-middle" style={{ width: size, height: size }} />;
  return <span style={{ color: s?.color ?? undefined }}>{s?.label ?? "？"}</span>;
}

/** 絵柄の画像を Images バケットの slots/ にアップロードして、パスを返す */
async function uploadSymbolImage(file: File): Promise<string> {
  const img = await compressImage(file, IMAGE_MAX_SIDE.slots);
  const path = `slots/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${img.ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, img.blob, { cacheControl: "3600", upsert: false, contentType: img.type || undefined });
  if (error) throw new Error(error.message);
  return path;
}

export const EMPTY_GAMBLE: GamblePayload = { faces: [], symbols: [], miss: [] };
export const defaultFaces = (n: number, old: GamblePayload["faces"] = []) =>
  Array.from({ length: n }, (_, i) => old.find((f) => f.face === i + 1) ?? { face: i + 1, weight: 1, skill_id: null });

const box = "rounded border border-black/20 bg-white px-2 py-1 dark:border-white/20 dark:bg-neutral-900";
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;

export function GambleEditor({
  kind,
  gamble,
  onChange,
  reels,
  speed,
  powerRate,
  chanceRate,
  onSlot,
  skills,
  symbols,
}: {
  kind: "dice" | "slot";
  gamble: GamblePayload;
  onChange: (g: GamblePayload) => void;
  reels: number;
  speed: number;
  powerRate: number;
  chanceRate: number;
  onSlot: (k: "slot_reels" | "slot_speed" | "slot_power_rate" | "slot_chance_rate", v: number) => void;
  /** 出せる特技（アクティブで、ダイス・スロットでないもの） */
  skills: { id: number; name: string }[];
  symbols: SlotSymbolRow[];
}) {
  const skillSelect = (value: number | null, set: (v: number | null) => void, none = "なし（何も起きない）") => (
    <select value={value ?? ""} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))} className={`${box} min-w-0 flex-1`}>
      <option value="">{none}</option>
      {skills.map((s) => (
        <option key={s.id} value={s.id}>{s.name}</option>
      ))}
    </select>
  );
  const nameOf = (id: number | null) => (id ? (skills.find((s) => s.id === id)?.name ?? `#${id}`) : "何も起きない");
  /** 威力・付与率（%）の入力。空・おかしな値は 100 */
  const rateInput = (label: string, value: number | undefined, set: (v: number) => void) => (
    <label className="flex shrink-0 items-center gap-0.5 text-xs" title={`${label}（%。100 で変わらない）`}>
      {label}
      <NumberInput
        min={0}
        max={1000}
        value={value ?? 100}
        onChange={(e) => {
          const n = Number(e.target.value);
          set(e.target.value === "" || !Number.isFinite(n) ? 100 : Math.min(1000, Math.max(0, n)));
        }}
        className={`${box} w-16`}
      />
      %
    </label>
  );

  if (kind === "dice") {
    const spec: GambleSpec = { kind: "dice", faces: gamble.faces.map((f) => ({ face: f.face, weight: f.weight, skillId: f.skill_id })) };
    const odds = gambleOutcomes(0, spec, undefined);
    return (
      <section className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-50/50 p-3 text-sm dark:bg-amber-950/20">
        <h3 className="font-semibold">🎲 ダイスの面</h3>
        <p className="text-xs opacity-70">
          使うとダイスを振り、出目の特技が出る（MP はこの特技のぶんだけ。出た特技の相手は自動で選ぶ）。
          プレイヤーはモンスターの詳細で、出目ごとにパーティのモンスターが持つ特技を選べる。ここの特技は、何も選んでいない出目で使う。
          「固定」にした出目はいつもここの特技（プレイヤーは変えられない）。威力・付与率は、出目ごとに出た特技にかける（プレイヤーが選んだ特技にも）
        </p>
        <label className="flex items-center gap-2">
          面の数
          <NumberInput
            min={1}
            max={20}
            value={gamble.faces.length}
            onChange={(e) => onChange({ ...gamble, faces: defaultFaces(Math.min(20, Math.max(1, Math.trunc(Number(e.target.value) || 6))), gamble.faces) })}
            className={`${box} w-20`}
          />
        </label>
        {gamble.faces.map((f, i) => (
          <div key={f.face} className="flex flex-wrap items-center gap-2">
            <span className="w-10 shrink-0 text-center font-bold">{f.face}</span>
            {skillSelect(f.skill_id, (v) => onChange({ ...gamble, faces: gamble.faces.map((x, j) => (j === i ? { ...x, skill_id: v, locked: v ? x.locked : false } : x)) }))}
            <label className="flex shrink-0 items-center gap-0.5 text-xs" title="プレイヤーのダイスの表で変えられないようにする">
              <input
                type="checkbox"
                checked={!!f.locked && f.skill_id !== null}
                disabled={f.skill_id === null}
                onChange={(e) => onChange({ ...gamble, faces: gamble.faces.map((x, j) => (j === i ? { ...x, locked: e.target.checked } : x)) })}
              />
              固定
            </label>
            {rateInput("威力", f.power_rate, (v) => onChange({ ...gamble, faces: gamble.faces.map((x, j) => (j === i ? { ...x, power_rate: v } : x)) }))}
            {rateInput("付与率", f.chance_rate, (v) => onChange({ ...gamble, faces: gamble.faces.map((x, j) => (j === i ? { ...x, chance_rate: v } : x)) }))}
            <span className="shrink-0 text-xs">出やすさ</span>
            <NumberInput
              min={0}
              value={f.weight}
              onChange={(e) => onChange({ ...gamble, faces: gamble.faces.map((x, j) => (j === i ? { ...x, weight: Math.max(0, Number(e.target.value) || 0) } : x)) })}
              className={`${box} w-20 shrink-0`}
            />
            <span className="w-14 shrink-0 text-right text-xs opacity-70">{pct(odds[i]?.p ?? 0)}</span>
          </div>
        ))}
      </section>
    );
  }

  const spec: GambleSpec = {
    kind: "slot",
    reels,
    speed,
    powerRate,
    chanceRate,
    symbols: gamble.symbols.map((s) => ({ id: s.symbol_id, name: "", label: "", color: null, count: s.count, skillId: s.skill_id })),
    miss: gamble.miss.map((m) => ({ skillId: m.skill_id, weight: m.weight })),
  };
  const odds = gambleOutcomes(0, spec, undefined);
  const missTotal = odds.slice(gamble.symbols.length).reduce((s, o) => s + o.p, 0);
  const unused = symbols.filter((s) => !gamble.symbols.some((x) => x.symbol_id === s.id));
  return (
    <section className="space-y-3 rounded-lg border border-fuchsia-500/40 bg-fuchsia-50/50 p-3 text-sm dark:bg-fuchsia-950/20">
      <h3 className="font-semibold">🎰 スロット</h3>
      <p className="text-xs opacity-70">
        使うとリールが回り、プレイヤーがタップで 1 本ずつ止める（オート・敵はランダム）。全部のリールで同じ絵柄なら、その絵柄の特技を「揃ったときの威力・付与率」× 絵柄ごとの威力・付与率で使う。
        揃わなければ外れの特技から 1 つ（MP はこの特技のぶんだけ）
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1">
          リールの数
          <NumberInput min={2} max={5} value={reels} onChange={(e) => onSlot("slot_reels", Math.min(5, Math.max(2, Math.trunc(Number(e.target.value) || 3))))} className={`${box} w-16`} />
        </label>
        <label className="flex items-center gap-1">
          速さ（1 秒に進む絵柄）
          <NumberInput min={0.5} max={30} step={0.5} value={speed} onChange={(e) => onSlot("slot_speed", Math.min(30, Math.max(0.5, Number(e.target.value) || 6)))} className={`${box} w-20`} />
        </label>
        <label className="flex items-center gap-1">
          揃ったときの威力
          <NumberInput min={0} max={1000} value={powerRate} onChange={(e) => onSlot("slot_power_rate", Math.min(1000, Math.max(0, Number(e.target.value) || 0)))} className={`${box} w-20`} />%
        </label>
        <label className="flex items-center gap-1">
          付与率
          <NumberInput min={0} max={1000} value={chanceRate} onChange={(e) => onSlot("slot_chance_rate", Math.min(1000, Math.max(0, Number(e.target.value) || 0)))} className={`${box} w-20`} />%
        </label>
      </div>
      <p className="text-xs opacity-60">リールが多いほど揃いにくい。揃ったときの威力・付与率を上げて釣り合いをとる（付与率は 100% まで）</p>

      <div className="space-y-1">
        <h4 className="font-semibold">リールの絵柄（1 本のリールに並ぶ数・揃ったときの特技・絵柄ごとの威力・付与率）</h4>
        {gamble.symbols.map((s, i) => {
          const sym = symbols.find((x) => x.id === s.symbol_id);
          return (
            <div key={s.symbol_id} className="flex flex-wrap items-center gap-2">
              <span className="flex w-24 shrink-0 items-center gap-1 truncate font-bold">
                <SymbolFace s={sym} />
                {sym?.name ?? ""}
              </span>
              <span className="shrink-0 text-xs">×</span>
              <NumberInput
                min={1}
                max={50}
                value={s.count}
                onChange={(e) => onChange({ ...gamble, symbols: gamble.symbols.map((x, j) => (j === i ? { ...x, count: Math.min(50, Math.max(1, Math.trunc(Number(e.target.value) || 1))) } : x)) })}
                className={`${box} w-16 shrink-0`}
              />
              {skillSelect(s.skill_id, (v) => onChange({ ...gamble, symbols: gamble.symbols.map((x, j) => (j === i ? { ...x, skill_id: v } : x)) }))}
              {rateInput("威力", s.power_rate, (v) => onChange({ ...gamble, symbols: gamble.symbols.map((x, j) => (j === i ? { ...x, power_rate: v } : x)) }))}
              {rateInput("付与率", s.chance_rate, (v) => onChange({ ...gamble, symbols: gamble.symbols.map((x, j) => (j === i ? { ...x, chance_rate: v } : x)) }))}
              <span className="w-14 shrink-0 text-right text-xs opacity-70">{pct(odds[i]?.p ?? 0)}</span>
              <button onClick={() => onChange({ ...gamble, symbols: gamble.symbols.filter((_, j) => j !== i) })} className="shrink-0 text-xs text-red-600 underline">
                外す
              </button>
            </div>
          );
        })}
        {gamble.symbols.length === 0 && symbols.length > 0 && (
          <p className="rounded bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
            リールに絵柄がありません（このままだとリールに何も出ず、いつも外れになります）。下で絵柄を足してください。
          </p>
        )}
        {unused.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
          <select
            value=""
            onChange={(e) => e.target.value && onChange({ ...gamble, symbols: [...gamble.symbols, { symbol_id: Number(e.target.value), count: 1, skill_id: null }] })}
            className={box}
          >
            <option value="">＋ 絵柄を足す</option>
            {unused.map((s) => (
              <option key={s.id} value={s.id}>{s.label} {s.name}</option>
            ))}
          </select>
          <button
            onClick={() => onChange({ ...gamble, symbols: [...gamble.symbols, ...unused.map((s) => ({ symbol_id: s.id, count: 1, skill_id: null }))] })}
            className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
          >
            ＋ 残りの絵柄をぜんぶ足す（{unused.length}）
          </button>
          </div>
        ) : (
          symbols.length === 0 && <p className="text-xs opacity-60">絵柄がまだありません。下の「絵柄の一覧」で作ってください。</p>
        )}
      </div>

      <div className="space-y-1">
        <h4 className="font-semibold">
          揃わなかったとき <span className="text-xs font-normal opacity-60">（{pct(missTotal)}。候補から出やすさの比率で 1 つ。1 つだけなら固定。なければ何も起きない）</span>
        </h4>
        {gamble.miss.map((m, i) => (
          <div key={i} className="flex items-center gap-2">
            {skillSelect(m.skill_id, (v) => v && onChange({ ...gamble, miss: gamble.miss.map((x, j) => (j === i ? { ...x, skill_id: v } : x)) }), "（特技を選ぶ）")}
            <span className="shrink-0 text-xs">出やすさ</span>
            <NumberInput
              min={0}
              value={m.weight}
              onChange={(e) => onChange({ ...gamble, miss: gamble.miss.map((x, j) => (j === i ? { ...x, weight: Math.max(0, Number(e.target.value) || 0) } : x)) })}
              className={`${box} w-20 shrink-0`}
            />
            <span className="w-14 shrink-0 text-right text-xs opacity-70">{pct(odds[gamble.symbols.length + i]?.p ?? 0)}</span>
            <button onClick={() => onChange({ ...gamble, miss: gamble.miss.filter((_, j) => j !== i) })} className="shrink-0 text-xs text-red-600 underline">
              外す
            </button>
          </div>
        ))}
        {skills.length > 0 && (
          <button
            onClick={() => onChange({ ...gamble, miss: [...gamble.miss, { skill_id: skills[0].id, weight: 1 }] })}
            className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400"
          >
            ＋ 外れの特技
          </button>
        )}
      </div>
      {odds.length > 0 && (
        <p className="text-xs opacity-70">
          ランダムに止めたときの確率: {odds.map((o, i) => `${i < gamble.symbols.length ? "揃う" : "外れ"}→${nameOf(o.skillId)} ${pct(o.p)}`).join(" / ")}
        </p>
      )}
      <SlotSymbolsEditor symbols={symbols} />
    </section>
  );
}

/** スロットの絵柄の一覧（全体で共通） */
function SlotSymbolsEditor({ symbols }: { symbols: SlotSymbolRow[] }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<(Omit<SlotSymbolRow, "id"> & { id: number | null })[]>(symbols);
  const [uploading, setUploading] = useState<number | null>(null);
  const pickImage = async (i: number, file: File | undefined) => {
    if (!file) return;
    setUploading(i);
    setMessage(null);
    try {
      const path = await uploadSymbolImage(file);
      setRows((rs) => rs.map((x, j) => (j === i ? { ...x, image_path: path } : x)));
    } catch (e) {
      setMessage({ text: `画像をアップロードできませんでした: ${e instanceof Error ? e.message : e}`, error: true });
    } finally {
      setUploading(null);
    }
  };
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  if (!open) {
    return (
      <button
        onClick={() => {
          setRows(symbols);
          setOpen(true);
        }}
        className="text-xs underline opacity-80"
      >
        絵柄の一覧を編集する（{symbols.length} 個）
      </button>
    );
  }
  const save = () =>
    startTransition(async () => {
      const res = await saveSlotSymbolsAction(rows);
      setMessage(res.error ? { text: res.error, error: true } : { text: "絵柄を保存しました" });
    });
  return (
    <div className="space-y-1 rounded border border-black/10 p-2 dark:border-white/10">
      <h4 className="font-semibold">
        絵柄の一覧 <span className="text-xs font-normal opacity-60">（すべてのスロットで共通。画像があればリールに画像を出す。文字は戦闘ログと、画像がないときに使う。消すと、使っているスロット・パッシブからも消える）</span>
      </h4>
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <input value={r.label} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="７" className={`${box} w-16`} title="リールに出す文字" />
          <input value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="セブン" className={`${box} min-w-0 flex-1`} />
          <input type="color" value={r.color ?? "#000000"} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} className="h-8 w-10" title="文字の色" />
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-black/10 bg-white text-lg font-black dark:border-white/15">
            <SymbolFace s={r} size={32} />
          </span>
          <label className="cursor-pointer text-xs underline">
            {uploading === i ? "アップロード中…" : r.image_path ? "画像を変える" : "画像を選ぶ"}
            <input type="file" accept="image/*" className="hidden" disabled={uploading !== null} onChange={(e) => pickImage(i, e.target.files?.[0])} />
          </label>
          {r.image_path && (
            <button onClick={() => setRows(rows.map((x, j) => (j === i ? { ...x, image_path: null } : x)))} className="text-xs underline opacity-70">
              画像を外す
            </button>
          )}
          <button onClick={() => setRows(rows.filter((_, j) => j !== i))} className="text-xs text-red-600 underline">
            消す
          </button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <button onClick={() => setRows([...rows, { id: null, name: "", label: "", color: null, image_path: null }])} className="rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400">
          ＋ 絵柄
        </button>
        <button onClick={save} disabled={pending || uploading !== null} className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">
          {pending ? "保存中…" : "絵柄を保存"}
        </button>
        {message && <span className={`text-xs ${message.error ? "text-red-600" : "text-emerald-700"}`}>{message.text}</span>}
      </div>
    </div>
  );
}
