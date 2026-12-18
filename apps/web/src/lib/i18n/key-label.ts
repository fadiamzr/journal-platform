import type { useTranslations } from "next-intl";

type Translator = ReturnType<typeof useTranslations>;

/**
 * Translates a stable backend key (e.g. "review_overdue", "user.role_changed") inside
 * the translator's namespace; falls back to the raw key when no message exists.
 * Dots are mapped to underscores because next-intl treats dots as nesting.
 */
export function keyLabel(t: Translator, key: string | undefined | null): string {
  if (!key) return "";
  const k = key.replace(/\./g, "_");
  return t.has(k) ? t(k) : key;
}
