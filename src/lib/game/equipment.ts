/** 装備の種類（Equipments.slot）。モンスター 1 体につき、種類ごとに 1 つまで身に着けられる */
export const EQUIPMENT_SLOTS = { weapon: "武器", armor: "防具", accessory: "アクセサリ" } as const;
export type EquipmentSlot = keyof typeof EQUIPMENT_SLOTS;

/** 強化値の上限 */
export const MAX_PLUS = 10;

/** 「木の剣+3」のような名前 */
export const equipmentName = (name: string, plus: number) => (plus > 0 ? `${name}+${plus}` : name);
