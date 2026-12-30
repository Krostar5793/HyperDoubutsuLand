import Link from "next/link";
import { publicImageUrl } from "@/lib/game/storage";
import { isScrollArea, scrollMembers, STAGE, type ElementProps, type ScreenLayout, type UiElement, type WidgetKind } from "@/lib/ui/types";

export type WidgetMap = Partial<Record<WidgetKind, React.ReactNode>>;

export function elementStyle(e: UiElement): React.CSSProperties {
  return {
    position: "absolute",
    left: e.x,
    top: e.y,
    width: e.width,
    height: e.height,
    zIndex: e.z_index,
  };
}

/**
 * 背景（色・画像・9 分割の画像）・文字・余白・枠線・角の丸みの見た目。
 * text / button / widget で共通（ゲーム画面とエディタで同じものを使う）
 */
export function boxStyle(p: ElementProps): React.CSSProperties {
  // 設定されていない項目は入れない（ほかの初期値を消さないように）
  const style: React.CSSProperties = {};
  if (p.color) style.color = p.color;
  if (p.fontSize) style.fontSize = p.fontSize;
  if (p.backgroundColor) style.backgroundColor = p.backgroundColor;
  if (p.borderRadius) style.borderRadius = p.borderRadius;
  if (p.padding !== undefined && p.padding !== null) style.padding = p.padding;
  if (p.bold) style.fontWeight = 700;
  if (p.borderWidth && p.borderColor) {
    style.border = `${p.borderWidth}px solid ${p.borderColor}`;
  }
  const url = publicImageUrl(p.imagePath ?? null);
  if (url) {
    if (p.imageSlice && p.imageSlice > 0) {
      // 9 分割: 角は伸ばさず、辺と中央だけを伸ばす（ウィンドウの枠など）
      style.borderStyle = "solid";
      style.borderWidth = p.imageSlice;
      style.borderColor = "transparent";
      style.borderImageSource = `url(${url})`;
      style.borderImageSlice = `${p.imageSlice} fill`;
      style.borderImageRepeat = "stretch";
    } else {
      style.backgroundImage = `url(${url})`;
      style.backgroundSize = p.fit === "fill" ? "100% 100%" : (p.fit ?? "cover");
      style.backgroundPosition = "center";
      style.backgroundRepeat = "no-repeat";
    }
  }
  return style;
}

/** text / button / image の見た目（ゲーム画面とエディタで共通） */
export function ElementBody({ element }: { element: UiElement }) {
  const p = element.props;
  if (element.type === "image") {
    const url = publicImageUrl(p.imagePath ?? null);
    if (!url) {
      return <div className="flex h-full w-full items-center justify-center border border-dashed border-current text-sm opacity-50">画像</div>;
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt="" className="h-full w-full" style={{ objectFit: p.fit ?? "contain" }} draggable={false} />
    );
  }
  if (element.type === "text" || element.type === "button") {
    return (
      <div
        className="flex h-full w-full items-center overflow-hidden"
        style={{
          paddingLeft: 8,
          paddingRight: 8,
          fontSize: 20,
          ...boxStyle(p),
          fontWeight: p.bold ? 700 : 400,
          justifyContent: p.align === "left" ? "flex-start" : p.align === "right" ? "flex-end" : "center",
          textAlign: p.align ?? "center",
          whiteSpace: "pre-wrap",
          lineHeight: 1.4,
        }}
      >
        {p.text}
      </div>
    );
  }
  return null;
}

/** ボタン・テキスト・画像を 1 つ描く（style は位置） */
function PlainElement({ e, style }: { e: UiElement; style: React.CSSProperties }) {
  const body = <ElementBody element={e} />;
  if (e.type === "button") {
    const action = e.props.action;
    if (action?.type === "navigate") {
      return (
        <Link href={action.to} style={style} className="block transition hover:brightness-110 active:scale-[0.98]">
          {body}
        </Link>
      );
    }
    return (
      <button type="button" style={style} className="block">
        {body}
      </button>
    );
  }
  return <div style={style}>{body}</div>;
}

/** 保存された配置どおりに画面を描く */
export function ScreenRenderer({ layout, widgets }: { layout: ScreenLayout; widgets: WidgetMap }) {
  const bg = publicImageUrl(layout.backgroundImagePath);
  const members = scrollMembers(layout.elements);
  const inArea = new Set([...members.values()].flat().map((e) => e.id));
  return (
    <div
      className="absolute inset-0"
      style={{
        backgroundColor: layout.backgroundColor ?? undefined,
        backgroundImage: bg ? `url(${bg})` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      {layout.elements.map((e) => {
        if (inArea.has(e.id)) return null;
        const style = elementStyle(e);
        if (isScrollArea(e)) {
          // 中の要素を、領域の左上からの位置で並べる。はみ出した分はスクロールで見る
          const list = members.get(e.id) ?? [];
          // 枠が画面の下にはみ出していても、見えるのは画面の下端まで（そこから先はスクロールで見る）
          const height = Math.max(8, Math.min(e.height, STAGE.height - e.y));
          const bottom = Math.max(height, ...list.map((m) => m.y - e.y + m.height + 8));
          return (
            // 余白は入れない（中の要素を、エディタで置いた位置どおりに出すため）
            <div key={e.id} style={{ ...style, height, ...boxStyle(e.props), padding: 0 }} className="overflow-x-hidden overflow-y-auto overscroll-contain">
              <div className="relative" style={{ height: bottom }}>
                {list.map((m) => (
                  <PlainElement key={m.id} e={m} style={{ ...elementStyle(m), left: m.x - e.x, top: m.y - e.y }} />
                ))}
              </div>
            </div>
          );
        }
        if (e.type === "widget") {
          const content = e.props.widget ? widgets[e.props.widget] : null;
          if (!content) return null;
          return (
            <div key={e.id} style={{ ...style, ...boxStyle(e.props) }} className="overflow-auto">
              {content}
            </div>
          );
        }
        return <PlainElement key={e.id} e={e} style={style} />;
      })}
    </div>
  );
}
