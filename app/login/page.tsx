"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // 세션 만료로 튕겨 온 경우 사유를 안내한다. (useSearchParams 의 CSR bail-out 회피)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("expired") === "1") {
      setNotice("세션이 만료되었습니다. 다시 로그인해 주세요.");
    }
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password: pw }),
      });
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        throw new Error(data?.message || "로그인에 실패했습니다.");
      }
      // 쿠키가 심어졌으므로 미들웨어가 대시보드 접근을 허용한다.
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "로그인에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 3 20 6v6c0 5-3.4 8.4-8 9.7C7.4 20.4 4 17 4 12V6l8-3Z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </div>
          <span className="text-[18px] font-extrabold text-content">
            Medi<span className="text-brand">View</span>
            <span className="ml-1.5 text-[13px] font-semibold text-muted">Admin</span>
          </span>
        </div>

        <h1 className="text-[24px] font-bold text-content">관리자 로그인</h1>
        <p className="mt-1 text-[14px] text-muted">콘솔에 접근하려면 로그인하세요.</p>

        {notice ? (
          <div
            role="status"
            className="mt-5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-[13px] text-content"
          >
            {notice}
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-7 space-y-4">
          <Field
            label="이메일"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@mediview.app"
          />
          <Field
            label="비밀번호"
            type="password"
            autoComplete="current-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="비밀번호"
          />
          {error ? <p className="text-[13px] text-danger">{error}</p> : null}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "로그인 중…" : "로그인"}
          </Button>
        </form>
      </div>
    </div>
  );
}
