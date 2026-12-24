"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readBasket, subscribeBasket } from "@/lib/basket-storage";
import { readRepos, subscribeRepos } from "@/lib/repo-watch";

/** Same four destinations in the masthead and in the bottom bar on phones. */
export function AppNav({ firstCategoryKey, placement }: { firstCategoryKey: string; placement: "top" | "bottom" }) {
  const pathname = usePathname();
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    const load = () => setSaved(readBasket().length + readRepos().length);
    load();
    const offBasket = subscribeBasket(load);
    const offRepos = subscribeRepos(load);
    return () => {
      offBasket();
      offRepos();
    };
  }, []);

  const links = [
    { href: "/", label: "부검실", active: pathname === "/" || pathname.startsWith("/tools/") },
    { href: "/findings", label: "실측 기록", active: pathname.startsWith("/findings") },
    { href: `/categories/${firstCategoryKey}`, label: "카테고리", active: pathname.startsWith("/categories/") },
    { href: "/stack", label: "내 스택", active: pathname.startsWith("/stack"), count: saved },
  ];

  return (
    <nav
      className={placement === "top" ? "top-nav" : "mobile-tabbar"}
      aria-label={placement === "top" ? "주요 메뉴" : "모바일 메뉴"}
    >
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.active ? "page" : undefined}>
          {l.label}
          {l.count ? <span className="num nav-count"> {l.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
