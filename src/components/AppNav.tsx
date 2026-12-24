"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readBasket, subscribeBasket } from "@/lib/basket-storage";

interface Category {
  key: string;
  name_ko: string;
}

function isHome(pathname: string) {
  return pathname === "/" || pathname.startsWith("/tools/");
}

export function SideMenu({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const [basketCount, setBasketCount] = useState(0);

  useEffect(() => {
    setBasketCount(readBasket().length);
    return subscribeBasket((list) => setBasketCount(list.length));
  }, []);

  function item(href: string, label: string, active = pathname === href, badge?: number) {
    return (
      <Link key={href} href={href} className="menu-item" aria-current={active ? "page" : undefined}>
        <span>{label}</span>
        {badge && badge > 0 ? <span className="nav-badge mono">{badge}</span> : null}
      </Link>
    );
  }

  return (
    <nav className="menu" aria-label="주요 메뉴">
      {item("/", "부검실", isHome(pathname))}
      {item("/findings", "사각지대 실측")}
      {item("/stack", "내 스택 워치", pathname === "/stack", basketCount)}
      <p className="menu-label">카테고리</p>
      {categories.map((c) => item(`/categories/${c.key}`, c.name_ko))}
    </nav>
  );
}

export function MobileBottomNav({ firstCategoryKey }: { firstCategoryKey: string }) {
  const pathname = usePathname();
  const [basketCount, setBasketCount] = useState(0);

  useEffect(() => {
    setBasketCount(readBasket().length);
    return subscribeBasket((list) => setBasketCount(list.length));
  }, []);

  const links = [
    { href: "/", label: "부검실", active: isHome(pathname) },
    { href: "/findings", label: "실측 기록", active: pathname === "/findings" },
    { href: `/categories/${firstCategoryKey}`, label: "카테고리", active: pathname.startsWith("/categories/") },
    { href: "/stack", label: basketCount > 0 ? `내 스택 (${basketCount})` : "내 스택", active: pathname === "/stack" },
  ];

  return (
    <nav className="mobile-tabbar" aria-label="모바일 빠른 메뉴">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="mobile-tab"
          aria-current={l.active ? "page" : undefined}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

export function HeaderTitle({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const category = categories.find((c) => pathname === `/categories/${c.key}`);
  const title = category
    ? category.name_ko
    : pathname === "/findings"
    ? "사각지대 실측 기록"
    : pathname === "/stack"
    ? "내 스택 워치"
    : pathname.startsWith("/tools/")
    ? "도구 부검 상세"
    : "스택 부검실";

  return <span className="app-header-title">{title}</span>;
}
