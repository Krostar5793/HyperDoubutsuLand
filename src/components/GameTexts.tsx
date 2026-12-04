"use client";

import { createContext, useCallback, useContext } from "react";
import { textOf, type TextKey, type TextMap, type TextVars } from "@/lib/ui/texts";

/** UI エディタの「テキスト」で変えた文章を、画面のどこからでも使えるようにする */
const Ctx = createContext<TextMap>({});

export function GameTextProvider({ value, children }: { value: TextMap; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** const t = useText(); t("log.chest") / t("chest.title", { count: 3 }) */
export function useText() {
  const map = useContext(Ctx);
  return useCallback((key: TextKey, vars?: TextVars) => textOf(map, key, vars), [map]);
}

export type TextFn = ReturnType<typeof useText>;
