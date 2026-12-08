export const CATEGORIES = [
  { key: "fresh-food", label: "Fresh food", icon: "🥬" },
  { key: "baskets", label: "Value baskets", icon: "🧺" },
  { key: "dairy", label: "Dairy", icon: "🥛" },
  { key: "household", label: "Household", icon: "🧼" },
  { key: "clothing", label: "Clothing", icon: "👕" },
  { key: "other", label: "Other", icon: "🛒" },
] as const;

export const LANGUAGES = [
  { key: "en", label: "English" },
  { key: "ve", label: "Tshivenda" },
  { key: "nso", label: "Sepedi" },
];

export function categoryIcon(key?: string | null) {
  return CATEGORIES.find((c) => c.key === key)?.icon ?? "🛒";
}
export function categoryLabel(key?: string | null) {
  return CATEGORIES.find((c) => c.key === key)?.label ?? "Other";
}
export function rand(n: number | string) {
  return "R" + Number(n).toFixed(2);
}
/** Strip characters that have meaning inside a PostgREST filter string. */
export function cleanSearch(q: string) {
  return q.replace(/[%*,()\\]/g, " ").trim().slice(0, 60);
}
export function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}
