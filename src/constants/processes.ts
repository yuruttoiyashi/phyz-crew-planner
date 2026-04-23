export const PROCESS_MASTER = [
  { key: 'receiving', label: '入荷' },
  { key: 'putaway', label: '棚入れ' },
  { key: 'picking', label: 'ピッキング' },
  { key: 'packing', label: '梱包' },
  { key: 'shipping', label: '出荷' },
  { key: 'returns', label: '返品' },
] as const;

export type ProcessKey = (typeof PROCESS_MASTER)[number]['key'];

export const createEmptyProcessNeeds = (): Record<ProcessKey, number> => ({
  receiving: 0,
  putaway: 0,
  picking: 0,
  packing: 0,
  shipping: 0,
  returns: 0,
});

export const createEmptySkillLevels = (): Record<ProcessKey, number> => ({
  receiving: 0,
  putaway: 0,
  picking: 0,
  packing: 0,
  shipping: 0,
  returns: 0,
});