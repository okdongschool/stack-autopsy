"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

interface Category {
  key: string;
  name_ko: string;
}

function isHome(pathname: string) {
  return pathname === "/" || pathname.startsWith("/tools/");
}

export function SideMenu({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const menuRef = useRef<HTMLElement>(null);

  // On narrow screens the menu scrolls sideways; keep the current page in view.
  useEffect(() => {
    const menu = menuRef.current;
    const current = menu?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!menu || !current) return;
    menu.scrollLeft = current.offsetLeft - menu.offsetLeft - (menu.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);

  function item(href: string, label: string, active = pathname === href) {
    return (
      <Link key={href} href={href} className="menu-item" aria-current={active ? "page" : undefined}>
        {label}
      </Link>
    );
  }

  return (
    <nav ref={menuRef} className="menu" aria-label="주요 메뉴">
      {item("/", "부검실", isHome(pathname))}
      {item("/findings", "실측 기록")}
      {item("/stack", "내 스택")}
      <p className="menu-label">카테고리</p>
      {categories.map((c) => item(`/categories/${c.key}`, c.name_ko))}
    </nav>
  );
}

export function HeaderTitle({ categories }: { categories: Category[] }) {
  const pathname = usePathname();
  const category = categories.find((c) => pathname === `/categories/${c.key}`);
  const title = category
    ? category.name_ko
    : pathname === "/findings"
    ? "실측 기록"
    : pathname === "/stack"
    ? "내 스택"
    : pathname.startsWith("/tools/")
    ? "도구 상세"
    : "부검실";

  return <span className="app-header-title">{title}</span>;
}
