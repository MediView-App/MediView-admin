import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { backendUrl, clearSession, RT_COOKIE } from "@/lib/session";

/**
 * 관리자 로그아웃(BFF). 백엔드에 리프레시 토큰 폐기를 요청하고, 성공 여부와
 * 무관하게 세션 쿠키를 정리한다(백엔드 장애로 로그아웃이 막히면 안 됨).
 */
export async function POST() {
  const store = await cookies();
  const rt = store.get(RT_COOKIE)?.value;
  if (rt) {
    try {
      await fetch(`${backendUrl()}/api/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
        cache: "no-store",
      });
    } catch {
      // 백엔드 폐기 실패는 무시 — 쿠키 정리가 우선.
    }
  }
  const res = NextResponse.json({ ok: true });
  clearSession(res);
  return res;
}
