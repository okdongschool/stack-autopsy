"use client";

export const BASKET_KEY = "stack-autopsy-basket-v1";
export const BASKET_EVENT = "stack-autopsy-basket-change";

export function readBasket(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BASKET_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function writeBasket(slugs: string[]): string[] {
  const unique = Array.from(new Set(slugs));
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BASKET_KEY, JSON.stringify(unique));
      window.dispatchEvent(new CustomEvent(BASKET_EVENT, { detail: unique }));
    } catch {
      // storage disabled or quota exceeded
    }
  }
  return unique;
}

export function toggleBasketSlug(slug: string): { next: string[]; added: boolean } {
  const current = readBasket();
  const exists = current.includes(slug);
  const next = exists ? current.filter((s) => s !== slug) : [...current, slug];
  writeBasket(next);
  return { next, added: !exists };
}

export function subscribeBasket(callback: (slugs: string[]) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<string[]>).detail;
    callback(Array.isArray(detail) ? detail : readBasket());
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === BASKET_KEY) callback(readBasket());
  };
  window.addEventListener(BASKET_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(BASKET_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}
