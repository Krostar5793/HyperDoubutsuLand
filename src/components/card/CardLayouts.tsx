"use client";

import { createContext, useContext } from "react";
import { defaultLayout, type ScreenLayout } from "@/lib/ui/types";

/** カードのデザイン（UI エディタの「カード: …」）を、画面のどこからでも使えるようにする */
export type CardLayouts = { battle: ScreenLayout; monster: ScreenLayout };

const Ctx = createContext<CardLayouts>({
  battle: defaultLayout("card_battle"),
  monster: defaultLayout("card_monster"),
});

export function CardLayoutProvider({ value, children }: { value: CardLayouts; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCardLayouts = () => useContext(Ctx);
