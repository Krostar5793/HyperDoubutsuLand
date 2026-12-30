"use client";

import { NumberInput as BaseNumberInput } from "@/components/NumberInput";
import { useCallback, useEffect, useRef, useState } from "react";
import { boxStyle, ElementBody } from "@/components/stage/ScreenRenderer";
import { publicImageUrl } from "@/lib/game/storage";
import { compressImage, IMAGE_MAX_SIDE } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";
import {
  cardSize,
  defaultLayout,
  isScrollArea,
  SCROLL_AREA,
  NAVIGATION_TARGETS,
  SCREENS,
  STAGE,
  WIDGETS,
  type ElementProps,
  type ScreenKey,
  type ScreenLayout,
  type UiElement,
  type WidgetKind,
} from "@/lib/ui/types";
import { resetLayoutAction, saveLayoutAction } from "./actions";
import { AdminNav } from "@/components/admin/AdminNav";
import { CardLayoutProvider } from "@/components/card/CardLayouts";
import { WidgetPreview } from "./previews";

const GRID = 8;
const snap = (v: number, on: boolean) => (on ? Math.round(v / GRID) * GRID : Math.round(v));
const newId = () => Math.random().toString(36).slice(2, 10);

type Drag = {
  id: string;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  orig: UiElement;
};

/** 画像を Images バケットの ui/ フォルダにアップロードして、パスを返す */
async function uploadImage(file: File): Promise<string> {
  const img = await compressImage(file, IMAGE_MAX_SIDE.ui);
  const ext = img.ext;
  const path = `ui/${Date.now()}-${newId()}.${ext}`;
  const { error } = await createClient().storage.from("Images").upload(path, img.blob, {
    cacheControl: "3600",
    upsert: false,
    contentType: img.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

export function UiEditor({
  initialLayouts,
  sampleImage,
  onOpenTexts,
}: {
  initialLayouts: ScreenLayout[];
  sampleImage: string | null;
  /** 「テキスト」（探索の記録・宝箱などの文章）の編集を開く */
  onOpenTexts?: () => void;
}) {
  const [layouts, setLayouts] = useState<Record<string, ScreenLayout>>(() =>
    Object.fromEntries(initialLayouts.map((l) => [l.key, l])),
  );
  const [screen, setScreen] = useState<ScreenKey>("home");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [snapOn, setSnapOn] = useState(true);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [scale, setScale] = useState(0.6);
  const canvasWrap = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  const layout = layouts[screen];
  const selected = layout.elements.find((e) => e.id === selectedId) ?? null;
  const isCard = SCREENS[screen].kind === "card";
  // 通常の画面は、下にはみ出して置いた要素（スクロール領域の中身）も見えるように、キャンバスを下へ伸ばす
  const overflowBottom = isCard ? 0 : Math.max(0, ...layout.elements.map((e) => e.y + e.height)) - STAGE.height;
  const canvas = isCard ? cardSize(layout) : { width: STAGE.width, height: STAGE.height + (overflowBottom > 0 ? overflowBottom + 40 : 0) };
  const [wrapWidth, setWrapWidth] = useState(800);
  // カードは小さいので最大 3 倍まで拡大して表示する
  useEffect(() => {
    setScale(Math.min(wrapWidth / canvas.width, isCard ? 3 : Infinity));
  }, [wrapWidth, canvas.width, isCard]);

  // キャンバスの幅に合わせて縮小率を決める
  useEffect(() => {
    const el = canvasWrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWrapWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const update = useCallback(
    (fn: (l: ScreenLayout) => ScreenLayout) => {
      setLayouts((all) => ({ ...all, [screen]: fn(all[screen]) }));
      setDirty((d) => new Set(d).add(screen));
    },
    [screen],
  );

  const updateElement = useCallback(
    (id: string, patch: Partial<UiElement>) =>
      update((l) => ({ ...l, elements: l.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
    [update],
  );

  const updateProps = (id: string, patch: Partial<ElementProps>) =>
    update((l) => ({
      ...l,
      elements: l.elements.map((e) => (e.id === id ? { ...e, props: { ...e.props, ...patch } } : e)),
    }));

  const removeElement = useCallback(
    (id: string) => {
      update((l) => ({ ...l, elements: l.elements.filter((e) => e.id !== id) }));
      setSelectedId(null);
    },
    [update],
  );

  // ドラッグで移動・サイズ変更
  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = (ev.clientX - d.startX) / scale;
      const dy = (ev.clientY - d.startY) / scale;
      if (d.mode === "move") {
        if (d.orig.props.widget === "card_frame") return; // カードの枠は動かさない
        updateElement(d.id, { x: snap(d.orig.x + dx, snapOn), y: snap(d.orig.y + dy, snapOn) });
      } else {
        updateElement(d.id, {
          width: Math.max(GRID, snap(d.orig.width + dx, snapOn)),
          height: Math.max(GRID, snap(d.orig.height + dy, snapOn)),
        });
      }
    };
    const onUp = () => (drag.current = null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [scale, snapOn, updateElement]);

  // 矢印キーで 1px（Shift で 10px）移動、Delete で削除
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!selected) return;
      const tag = (ev.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const step = ev.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      if (moves[ev.key]) {
        ev.preventDefault();
        const [mx, my] = moves[ev.key];
        updateElement(selected.id, { x: selected.x + mx, y: selected.y + my });
      } else if (ev.key === "Delete" || ev.key === "Backspace") {
        ev.preventDefault();
        removeElement(selected.id);
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "d") {
        ev.preventDefault();
        duplicateElement(selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, updateElement, removeElement]);

  /** 要素を複製する（表示領域は 1 つの画面に 1 つまでなので複製しない） */
  function duplicateElement(e: UiElement) {
    if (e.type === "widget") return;
    const maxZ = Math.max(0, ...layout.elements.map((x) => x.z_index));
    const copy: UiElement = { ...e, id: newId(), x: e.x + 16, y: e.y + 16, z_index: maxZ + 1, props: { ...e.props } };
    update((l) => ({ ...l, elements: [...l.elements, copy] }));
    setSelectedId(copy.id);
  }

  /** キャンバスに画像ファイルをドロップしたら、その位置に画像を置く */
  const stageRef = useRef<HTMLDivElement>(null);
  const onDropFiles = async (ev: React.DragEvent) => {
    ev.preventDefault();
    const files = [...ev.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
    if (!files.length || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = Math.round((ev.clientX - rect.left) / scale);
    const y = Math.round((ev.clientY - rect.top) / scale);
    await run(async () => {
      for (const [i, file] of files.entries()) {
        const path = await uploadImage(file);
        const size = await imageSize(file);
        const maxZ = Math.max(0, ...layout.elements.map((x) => x.z_index));
        const el: UiElement = {
          id: newId(),
          type: "image",
          x: snap(x - size.width / 2 + i * 16, snapOn),
          y: snap(y - size.height / 2 + i * 16, snapOn),
          width: size.width,
          height: size.height,
          z_index: maxZ + 1 + i,
          props: { imagePath: path, fit: "contain" },
        };
        update((l) => ({ ...l, elements: [...l.elements, el] }));
        setSelectedId(el.id);
      }
    }, "画像を置きました");
  };

  const startDrag = (ev: React.PointerEvent, e: UiElement, mode: Drag["mode"]) => {
    ev.stopPropagation();
    ev.preventDefault();
    setSelectedId(e.id);
    drag.current = { id: e.id, mode, startX: ev.clientX, startY: ev.clientY, orig: e };
  };

  const addElement = (type: UiElement["type"], widget?: WidgetKind) => {
    const maxZ = Math.max(0, ...layout.elements.map((e) => e.z_index));
    const base = isCard ? { id: newId(), x: 8, y: 8, z_index: maxZ + 1 } : { id: newId(), x: 520, y: 300, z_index: maxZ + 1 };
    const el: UiElement =
      type === "text"
        ? { ...base, type, width: 320, height: 64, props: { text: "テキスト", fontSize: 28, align: "center" } }
        : type === "button"
          ? {
              ...base,
              type,
              width: 220,
              height: 64,
              props: {
                text: "ボタン",
                fontSize: 22,
                bold: true,
                color: "#ffffff",
                backgroundColor: "#059669",
                borderRadius: 12,
                align: "center",
                action: { type: "none" },
              },
            }
          : type === "image"
            ? { ...base, type, width: 240, height: 240, props: { fit: "contain" } }
            : isCard
              ? widget === "card_frame"
                ? { ...base, x: 0, y: 0, z_index: 0, type, width: 210, height: 100, props: { widget } }
                : { ...base, x: 8, y: 8, type, width: widget === "card_icon" ? 40 : 96, height: widget === "card_icon" ? 40 : 18, props: { widget, fontSize: 12 } }
              : widget === SCROLL_AREA
                ? { ...base, x: 8, y: 72, z_index: 0, type, width: 192, height: 640, props: { widget } }
                : { ...base, x: 212, y: 80, type, width: 800, height: 560, props: { widget } };
    update((l) => ({ ...l, elements: [...l.elements, el] }));
    setSelectedId(el.id);
  };

  const run = async (fn: () => Promise<{ error?: string } | void>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fn();
      if (res && res.error) setMessage({ text: res.error, error: true });
      else setMessage({ text: ok });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const res = await saveLayoutAction(layout);
      if (!res.error) {
        setLayouts((all) => ({ ...all, [screen]: { ...all[screen], isDefault: false } }));
        setDirty((d) => {
          const n = new Set(d);
          n.delete(screen);
          return n;
        });
      }
      return res;
    }, "保存しました");

  const reset = () => {
    if (!confirm(`「${SCREENS[screen].name}」の配置を初期状態に戻します。よろしいですか？`)) return;
    run(async () => {
      const res = await resetLayoutAction(screen);
      if (!res.error) {
        setLayouts((all) => ({ ...all, [screen]: defaultLayout(screen) }));
        setSelectedId(null);
        setDirty((d) => {
          const n = new Set(d);
          n.delete(screen);
          return n;
        });
      }
      return res;
    }, "初期配置に戻しました");
  };

  const onUpload = async (file: File | undefined, apply: (path: string) => void) => {
    if (!file) return;
    await run(async () => apply(await uploadImage(file)), "画像をアップロードしました");
  };

  const usedWidgets = new Set(layout.elements.filter((e) => e.type === "widget").map((e) => e.props.widget));
  const availableWidgets = [
    ...(SCREENS[screen].widgets as readonly WidgetKind[]).filter((w) => !usedWidgets.has(w)),
    // スクロール領域は、通常の画面ならいくつでも置ける
    ...(SCREENS[screen].kind === "page" ? [SCROLL_AREA] : []),
  ];
  const bgUrl = publicImageUrl(layout.backgroundImagePath);
  const sorted = [...layout.elements].sort((a, b) => a.z_index - b.z_index);

  return (
    <div className="flex h-screen flex-col bg-neutral-100 text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100">
      {/* ツールバー */}
      <header className="flex flex-wrap items-center gap-2 border-b border-black/10 bg-white px-4 py-2 dark:border-white/15 dark:bg-neutral-950">
        <AdminNav current="ui" />
        <span className="mx-2 h-6 w-px bg-black/10 dark:bg-white/15" />
        {onOpenTexts && (
          <button onClick={onOpenTexts} className="rounded border border-emerald-600 px-2 py-1 text-sm text-emerald-700 dark:text-emerald-400">
            テキスト
          </button>
        )}
        <select
          value={screen}
          onChange={(e) => {
            setScreen(e.target.value as ScreenKey);
            setSelectedId(null);
          }}
          className="rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
        >
          {(Object.keys(SCREENS) as ScreenKey[]).map((k) => (
            <option key={k} value={k}>
              {SCREENS[k].name}
              {dirty.has(k) ? " ●" : ""}
            </option>
          ))}
        </select>
        <span className="text-xs opacity-60">{layout.isDefault && !dirty.has(screen) ? "初期配置" : ""}</span>
        <span className="mx-2 h-6 w-px bg-black/10 dark:bg-white/15" />
        <button onClick={() => addElement("text")} className="rounded border px-2 py-1 text-sm">
          ＋テキスト
        </button>
        <button onClick={() => addElement("button")} className="rounded border px-2 py-1 text-sm">
          ＋ボタン
        </button>
        <button onClick={() => addElement("image")} className="rounded border px-2 py-1 text-sm">
          ＋画像
        </button>
        {availableWidgets.map((w) => (
          <button key={w} onClick={() => addElement("widget", w)} className="rounded border px-2 py-1 text-sm">
            ＋{WIDGETS[w]}
          </button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-sm">
          <input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} />
          {GRID}px グリッドに合わせる
        </label>
        <div className="ml-auto flex items-center gap-2">
          {message && (
            <span className={`text-sm ${message.error ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>{message.text}</span>
          )}
          <button disabled={busy} onClick={reset} className="rounded border border-red-500 px-3 py-1 text-sm text-red-600 disabled:opacity-50">
            初期配置に戻す
          </button>
          <button
            disabled={busy || !dirty.has(screen)}
            onClick={save}
            className="rounded bg-emerald-600 px-4 py-1 text-sm font-semibold text-white disabled:opacity-40"
          >
            保存
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* キャンバス */}
        <div className="min-w-0 flex-1 overflow-auto p-4">
          <CardLayoutProvider value={{ battle: layouts.card_battle, monster: layouts.card_monster }}>
          <div ref={canvasWrap} className="w-full">
            <div style={{ width: canvas.width * scale, height: canvas.height * scale }} className="shadow-lg">
              <div
                ref={stageRef}
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={onDropFiles}
                className="relative origin-top-left overflow-hidden bg-[var(--stage-bg)] text-[var(--stage-fg)]"
                style={{
                  width: canvas.width,
                  height: canvas.height,
                  transform: `scale(${scale})`,
                  backgroundColor: layout.backgroundColor ?? undefined,
                  backgroundImage: bgUrl ? `url(${bgUrl})` : undefined,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
                onPointerDown={() => setSelectedId(null)}
              >
                {sorted.map((e) => (
                  <div
                    key={e.id}
                    onPointerDown={(ev) => startDrag(ev, e, "move")}
                    className={`absolute cursor-move select-none ${
                      e.id === selectedId ? "outline outline-2 outline-sky-500" : "hover:outline hover:outline-1 hover:outline-sky-400"
                    }`}
                    style={{ left: e.x, top: e.y, width: e.width, height: e.height, zIndex: e.z_index }}
                  >
                    {isScrollArea(e) ? (
                      <div className="pointer-events-none relative h-full w-full border-2 border-dashed border-violet-500 bg-violet-500/5" style={boxStyle(e.props)}>
                        <span
                          className="absolute top-0 left-0 rounded-br bg-violet-500/80 font-semibold whitespace-nowrap text-white"
                          style={{ fontSize: 11 / scale, padding: `0 ${4 / scale}px`, lineHeight: 1.4 }}
                        >
                          スクロール領域
                        </span>
                      </div>
                    ) : e.type === "widget" ? (
                      // 表示領域: 見本の中身に「見た目」の設定をかけて表示する（操作はできない）
                      <div className="pointer-events-none relative h-full w-full overflow-hidden" style={boxStyle(e.props)}>
                        <WidgetPreview element={e} sampleImage={sampleImage} />
                        <span
                          className="absolute top-0 left-0 rounded-br bg-sky-500/80 font-semibold whitespace-nowrap text-white opacity-80"
                          // 拡大表示でもラベルが大きくなりすぎないように、表示倍率で割る
                          style={{ fontSize: 11 / scale, padding: `0 ${4 / scale}px`, lineHeight: 1.4 }}
                        >
                          {e.props.widget ? WIDGETS[e.props.widget] : "表示領域"}
                        </span>
                      </div>
                    ) : (
                      <ElementBody element={e} />
                    )}
                    {e.id === selectedId && (
                      <div
                        onPointerDown={(ev) => startDrag(ev, e, "resize")}
                        className="absolute -right-2 -bottom-2 h-5 w-5 cursor-se-resize rounded-sm border-2 border-white bg-sky-500"
                        title="ドラッグでサイズ変更"
                      />
                    )}
                  </div>
                ))}
                {overflowBottom > 0 && (
                  // ここから下はゲーム画面の外（スクロール領域の中の要素だけ、スクロールで見られる）
                  <div
                    className="pointer-events-none absolute right-0 left-0 bg-black/25"
                    style={{ top: STAGE.height, bottom: 0, zIndex: 9999, borderTop: `${2 / scale}px dashed #dc2626` }}
                  >
                    <span className="absolute top-0 right-0 bg-red-600 px-1 font-semibold text-white" style={{ fontSize: 11 / scale }}>
                      ここから下は画面の外（スクロール領域の中だけ、スクロールで見られます）
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
          </CardLayoutProvider>
          {isCard && (
            <p className="mt-2 text-xs opacity-70">
              カードのデザインです。「カードの枠」の大きさがカードの大きさになります（枠は左上に固定）。中の部品は見本のモンスターで表示しています。
            </p>
          )}
          <p className="mt-2 text-xs opacity-60">
            要素をドラッグで移動、右下の四角でサイズ変更。矢印キーで 1px（Shift で 10px）移動、Delete で削除、Ctrl+D で複製。
            画像ファイルをキャンバスにドラッグ＆ドロップすると、その位置に置けます。
          </p>
        </div>

        {/* プロパティパネル */}
        <aside className="w-80 shrink-0 space-y-4 overflow-y-auto border-l border-black/10 bg-white p-4 text-sm dark:border-white/15 dark:bg-neutral-950">
          {!selected && isCard ? (
            <section className="space-y-3">
              <h2 className="font-bold">{SCREENS[screen].name}</h2>
              <p className="text-xs opacity-70">
                カードの背景（アイコンやゲージの後ろの部分）の画像・色・枠線は、「カードの枠」の「見た目」で設定します。全種族のカードに共通です。
              </p>
              <button
                onClick={() => setSelectedId(layout.elements.find((e) => e.props.widget === "card_frame")?.id ?? null)}
                className="w-full rounded-md bg-emerald-600 px-3 py-2 font-semibold text-white"
              >
                カードの枠（背景）を編集する
              </button>
              <p className="text-xs opacity-60">中の部品は、キャンバスでクリックすると選べます。</p>
            </section>
          ) : !selected ? (
            <section className="space-y-3">
              <h2 className="font-bold">背景（{SCREENS[screen].name}）</h2>
              <Field label="背景色">
                <ColorInput value={layout.backgroundColor} onChange={(v) => update((l) => ({ ...l, backgroundColor: v }))} />
              </Field>
              <Field label="背景画像">
                <ImageInput
                  path={layout.backgroundImagePath}
                  onUpload={(f) => onUpload(f, (path) => update((l) => ({ ...l, backgroundImagePath: path })))}
                  onClear={() => update((l) => ({ ...l, backgroundImagePath: null }))}
                />
              </Field>
              <p className="text-xs opacity-60">要素をクリックすると、その要素の設定が表示されます。</p>
            </section>
          ) : (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">
                  {selected.type === "text" && "テキスト"}
                  {selected.type === "button" && "ボタン"}
                  {selected.type === "image" && "画像"}
                  {selected.type === "widget" && `表示領域: ${selected.props.widget ? WIDGETS[selected.props.widget] : ""}`}
                </h2>
                <span className="flex gap-3">
                  {selected.type !== "widget" && (
                    <button onClick={() => duplicateElement(selected)} className="underline">
                      複製
                    </button>
                  )}
                  <button onClick={() => removeElement(selected.id)} className="text-red-600 underline">
                    削除
                  </button>
                </span>
              </div>

              {isScrollArea(selected) && (
                <p className="rounded bg-violet-50 p-2 text-xs dark:bg-violet-950">
                  この枠の横幅に収まり、上端より下に置いたボタン・テキスト・画像は、ゲーム画面ではこの枠の中でスクロールします。
                  枠の下（画面の外）にはみ出して置いてもかまいません。スマホでボタンを大きくしたいときなどに使います。
                  枠を画面の下まで伸ばしても、見えるのは画面の下端（赤い点線）までで、そこから先をスクロールします。
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {(["x", "y", "width", "height"] as const).map((k) => (
                  <Field key={k} label={{ x: "X", y: "Y", width: "幅", height: "高さ" }[k]}>
                    <NumberInput value={selected[k]} onChange={(v) => updateElement(selected.id, { [k]: v })} />
                  </Field>
                ))}
              </div>
              <Field label="重なり順（大きいほど前）">
                <div className="flex gap-2">
                  <NumberInput value={selected.z_index} onChange={(v) => updateElement(selected.id, { z_index: v })} />
                  <button
                    className="rounded border px-2"
                    onClick={() => updateElement(selected.id, { z_index: Math.max(...layout.elements.map((e) => e.z_index)) + 1 })}
                  >
                    最前面
                  </button>
                </div>
              </Field>

              {(selected.type === "text" || selected.type === "button") && (
                <>
                  <Field label="文字">
                    <textarea
                      value={selected.props.text ?? ""}
                      onChange={(e) => updateProps(selected.id, { text: e.target.value })}
                      rows={2}
                      className="w-full rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
                    />
                  </Field>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={!!selected.props.bold} onChange={(e) => updateProps(selected.id, { bold: e.target.checked })} />
                      太字
                    </label>
                    <select
                      value={selected.props.align ?? "center"}
                      onChange={(e) => updateProps(selected.id, { align: e.target.value as ElementProps["align"] })}
                      className="rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
                    >
                      <option value="left">左寄せ</option>
                      <option value="center">中央</option>
                      <option value="right">右寄せ</option>
                    </select>
                  </div>
                </>
              )}

              {selected.type === "button" && (
                <Field label="押したときの動作">
                  <select
                    value={selected.props.action?.type === "navigate" ? selected.props.action.to : ""}
                    onChange={(e) =>
                      updateProps(selected.id, {
                        action: e.target.value ? { type: "navigate", to: e.target.value } : { type: "none" },
                      })
                    }
                    className="w-full rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
                  >
                    <option value="">何もしない</option>
                    {NAVIGATION_TARGETS.map((t) => (
                      <option key={t.to} value={t.to}>
                        「{t.label}」へ移動
                      </option>
                    ))}
                  </select>
                </Field>
              )}

              {selected.type === "image" && (
                <>
                  <Field label="画像">
                    <ImageInput
                      path={selected.props.imagePath ?? null}
                      onUpload={(f) => onUpload(f, (path) => updateProps(selected.id, { imagePath: path }))}
                      onClear={() => updateProps(selected.id, { imagePath: undefined })}
                    />
                  </Field>
                  <Field label="収め方">
                    <select
                      value={selected.props.fit ?? "contain"}
                      onChange={(e) => updateProps(selected.id, { fit: e.target.value as ElementProps["fit"] })}
                      className="w-full rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
                    >
                      <option value="contain">全体を収める</option>
                      <option value="cover">枠を埋める（はみ出しは切り取り）</option>
                      <option value="fill">枠に合わせて伸ばす</option>
                    </select>
                  </Field>
                </>
              )}

              {selected.type === "widget" && (
                <p className="text-xs opacity-70">
                  この領域には、ゲームの画面の中身（一覧やボタンなど）が表示されます。キャンバスの中身は見本です。中身が収まらないときはスクロールします。
                </p>
              )}

              {selected.type !== "image" && (
                <AppearanceFields
                  props={selected.props}
                  onChange={(patch) => updateProps(selected.id, patch)}
                  onUpload={(f) => onUpload(f, (path) => updateProps(selected.id, { imagePath: path }))}
                />
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

/** 画像の大きさ（大きすぎるときは 400px に収める） */
function imageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = Math.min(1, 400 / Math.max(img.width, img.height));
      resolve({ width: Math.max(GRID, Math.round(img.width * ratio)), height: Math.max(GRID, Math.round(img.height * ratio)) });
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => resolve({ width: 240, height: 240 });
    img.src = URL.createObjectURL(file);
  });
}

/** テキスト・ボタン・表示領域に共通の「見た目」 */
function AppearanceFields({
  props: p,
  onChange,
  onUpload,
}: {
  props: ElementProps;
  onChange: (patch: Partial<ElementProps>) => void;
  onUpload: (file: File | undefined) => void;
}) {
  return (
    <div className="space-y-3 border-t border-black/10 pt-3 dark:border-white/15">
      <h3 className="font-bold">見た目</h3>
      <div className="grid grid-cols-2 gap-2">
        <Field label="文字サイズ">
          <NumberInput value={p.fontSize ?? 0} onChange={(v) => onChange({ fontSize: v || undefined })} />
        </Field>
        <Field label="角の丸み">
          <NumberInput value={p.borderRadius ?? 0} onChange={(v) => onChange({ borderRadius: v || undefined })} />
        </Field>
        <Field label="内側の余白">
          <NumberInput value={p.padding ?? 0} onChange={(v) => onChange({ padding: v || undefined })} />
        </Field>
        <Field label="枠線の太さ">
          <NumberInput value={p.borderWidth ?? 0} onChange={(v) => onChange({ borderWidth: v || undefined })} />
        </Field>
      </div>
      <Field label="文字色">
        <ColorInput value={p.color ?? null} onChange={(v) => onChange({ color: v ?? undefined })} />
      </Field>
      <Field label="背景色">
        <ColorInput value={p.backgroundColor ?? null} onChange={(v) => onChange({ backgroundColor: v ?? undefined })} />
      </Field>
      <Field label="枠線の色">
        <ColorInput value={p.borderColor ?? null} onChange={(v) => onChange({ borderColor: v ?? undefined })} />
      </Field>
      <Field label="背景画像（ウィンドウの枠など）">
        <ImageInput path={p.imagePath ?? null} onUpload={onUpload} onClear={() => onChange({ imagePath: undefined })} />
      </Field>
      {p.imagePath && (
        <>
          <Field label="背景画像の表示">
            <select
              value={p.imageSlice ? "slice" : (p.fit ?? "cover")}
              onChange={(e) =>
                e.target.value === "slice"
                  ? onChange({ imageSlice: p.imageSlice || 24 })
                  : onChange({ imageSlice: undefined, fit: e.target.value as ElementProps["fit"] })
              }
              className="w-full rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
            >
              <option value="cover">枠を埋める（はみ出しは切り取り）</option>
              <option value="contain">全体を収める</option>
              <option value="fill">枠に合わせて伸ばす</option>
              <option value="slice">9 分割（角を伸ばさない。ウィンドウ向け）</option>
            </select>
          </Field>
          {!!p.imageSlice && (
            <Field label="9 分割の角の大きさ（画像の px）">
              <NumberInput value={p.imageSlice} onChange={(v) => onChange({ imageSlice: Math.max(1, v) })} />
            </Field>
          )}
        </>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs opacity-70">{label}</span>
      {children}
    </label>
  );
}

function NumberInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <BaseNumberInput
      value={Math.round(value)}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className="w-full rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
    />
  );
}

function ColorInput({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" value={value ?? "#ffffff"} onChange={(e) => onChange(e.target.value)} className="h-8 w-12" />
      <input
        type="text"
        value={value ?? ""}
        placeholder="なし"
        onChange={(e) => onChange(e.target.value || null)}
        className="w-full rounded border border-black/20 bg-transparent px-2 py-1 dark:border-white/20"
      />
      {value && (
        <button type="button" onClick={() => onChange(null)} className="shrink-0 text-xs underline">
          なし
        </button>
      )}
    </div>
  );
}

function ImageInput({
  path,
  onUpload,
  onClear,
}: {
  path: string | null;
  onUpload: (file: File | undefined) => void;
  onClear: () => void;
}) {
  const url = publicImageUrl(path);
  return (
    <div className="space-y-2">
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="max-h-32 rounded border border-black/10 object-contain dark:border-white/15" />
      )}
      <input type="file" accept="image/*" onChange={(e) => onUpload(e.target.files?.[0])} className="block w-full text-xs" />
      {path && (
        <div className="flex items-center justify-between gap-2 text-xs opacity-70">
          <span className="truncate">{path}</span>
          <button type="button" onClick={onClear} className="shrink-0 underline">
            外す
          </button>
        </div>
      )}
    </div>
  );
}
