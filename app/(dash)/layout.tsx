"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ToastProvider } from "@/components/Toast";

const nav = [
  { href: "/", label: "대시보드", icon: "grid" },
  { href: "/organizations", label: "기관 승인", icon: "building" },
  { href: "/doctors", label: "의료진 검증", icon: "badge" },
  { href: "/reviews", label: "리뷰 관리", icon: "star" },
  { href: "/users", label: "사용자", icon: "users" },
  { href: "/reports", label: "보고서", icon: "chart" },
  { href: "/audit", label: "감사 로그", icon: "shield" },
];

function Icon({ name }: { name: string }) {
  const p: Record<string, string> = {
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    building: "M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M9 7h.01M12 7h.01M9 11h.01M12 11h.01M15 21V11h4v10",
    users: "M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
    chart: "M3 3v18h18M8 15v3M13 10v8M18 6v12",
    badge: "M12 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM8.5 13.5 7 22l5-3 5 3-1.5-8.5",
    star: "M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.8 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z",
    shield: "M12 3 20 6v6c0 5-3.4 8.4-8 9.7C7.4 20.4 4 17 4 12V6l8-3Z",
  };
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={p[name]} />
    </svg>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2 px-2">
      <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-white">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 3 20 6v6c0 5-3.4 8.4-8 9.7C7.4 20.4 4 17 4 12V6l8-3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      </div>
      <span className="text-[16px] font-extrabold text-content">
        Medi<span className="text-brand">View</span>
      </span>
      <span className="text-[12px] font-semibold text-subtle">Admin</span>
    </div>
  );
}

export default function DashLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // 라우트 이동 시 드로어 닫기.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // 인증 게이트는 미들웨어(서버)가 담당한다. 세션 없이 이 레이아웃이 렌더될 일이 없다.
  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // 무시 — 어차피 로그인으로 보낸다.
    }
    router.replace("/login");
    router.refresh();
  };

  const NavLinks = () => (
    <nav className="mt-8 flex flex-1 flex-col gap-1">
      {nav.map((n) => {
        const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-medium transition-colors ${
              active
                ? "bg-primary-50 text-brand-ink"
                : "text-muted hover:bg-surface-2 hover:text-content"
            }`}
          >
            <Icon name={n.icon} />
            {n.label}
          </Link>
        );
      })}
    </nav>
  );

  const LogoutBtn = () => (
    <button
      onClick={logout}
      disabled={loggingOut}
      className="mt-2 flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-content disabled:opacity-50"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
      </svg>
      로그아웃
    </button>
  );

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-canvas">
        {/* 데스크톱 사이드바 */}
        <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface px-4 py-6 md:flex">
          <Brand />
          <NavLinks />
          <LogoutBtn />
        </aside>

        {/* 모바일 상단바 */}
        <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur-md md:hidden">
          <Brand />
          <button
            onClick={() => setDrawerOpen(true)}
            aria-label="메뉴 열기"
            aria-expanded={drawerOpen}
            className="grid h-10 w-10 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-content"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        </header>

        {/* 모바일 드로어 */}
        {drawerOpen ? (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="탐색 메뉴">
            <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
            <div className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-line bg-surface px-4 py-5 shadow-xl">
              <div className="flex items-center justify-between">
                <Brand />
                <button
                  onClick={() => setDrawerOpen(false)}
                  aria-label="메뉴 닫기"
                  className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-content"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <NavLinks />
              <LogoutBtn />
            </div>
          </div>
        ) : null}

        {/* 본문 */}
        <main className="flex-1 md:ml-60">
          <div className="mx-auto max-w-[1080px] px-6 pb-8 pt-20 md:px-10 md:py-8">{children}</div>
        </main>
      </div>
    </ToastProvider>
  );
}
