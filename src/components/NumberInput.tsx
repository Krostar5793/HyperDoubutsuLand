"use client";

import { useState, type InputHTMLAttributes } from "react";

/**
 * 数字の入力欄（<input type="number"> の代わり）。
 * 入力中は空欄にできる（消して打ち直せる）。空欄のときも onChange は呼ぶので、
 * 空欄を「なし」として扱う欄はそのまま空欄で保存でき、数字が必要な欄は、欄から離れると直した値（0 や最小値）が出る
 */
export function NumberInput({ value, onChange, onFocus, onBlur, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  // 入力中の文字（入力していないときは null で、value をそのまま出す）
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="number"
      value={draft ?? value ?? ""}
      onFocus={(e) => {
        setDraft(e.target.value);
        onFocus?.(e);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange?.(e);
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
    />
  );
}
