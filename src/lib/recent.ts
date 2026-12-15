// Rows added in this session are shown first and marked "New" in setup / catalogue lists.
const recent = new Set<string>();
export const markNew = (id: string) => { recent.add(id); };
export const isNew = (id: string) => recent.has(id);
export type SortMode = 'newest' | 'az' | 'order';
