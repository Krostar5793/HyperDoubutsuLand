"use client";

import { WikiMarkdown } from "@/components/wiki/WikiMarkdown";

/** ヘルプの本文: Markdown。改行 1 つもそのまま改行にする（もとの文章は改行で区切っているため） */
export function HelpBody({ body }: { body: string }) {
  return <WikiMarkdown body={body.replace(/\r\n/g, "\n").replace(/([^\n])\n(?!\n)/g, "$1  \n")} />;
}
