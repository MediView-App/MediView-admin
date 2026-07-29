import type { NextResponse } from "next/server";

/**
 * 관리자 세션 쿠키 관리(서버 전용 — 라우트 핸들러에서만 임포트할 것).
 *
 * 액세스/리프레시 토큰을 브라우저 JS 가 읽을 수 없는 HttpOnly 쿠키로 보관한다.
 * 클라이언트는 토큰을 직접 만지지 않고, 같은 오리진의 BFF 프록시(app/api/proxy)를
 * 통해서만 백엔드를 호출한다. XSS 로 토큰이 탈취되는 경로를 원천 차단한다.
 */

export const AT_COOKIE = "mv_at";
export const RT_COOKIE = "mv_rt";

const PROD = process.env.NODE_ENV === "production";

/** 프록시가 실제로 호출할 백엔드 주소(서버 사이드 전용). */
export function backendUrl(): string {
  return process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
}

/** JWT payload 의 exp(초)를 디코드. 실패 시 null. */
export function jwtExp(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(b64, "base64").toString("utf8");
    const payload = JSON.parse(json) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp : null;
  } catch {
    return null;
  }
}

/** 토큰 만료 시각으로 쿠키 maxAge(초)를 산정. 디코드 실패 시 fallback. */
function maxAgeFor(token: string, fallback: number): number {
  const exp = jwtExp(token);
  if (!exp) return fallback;
  const secs = exp - Math.floor(Date.now() / 1000);
  return secs > 30 ? secs : fallback;
}

const baseOptions = {
  httpOnly: true,
  secure: PROD,
  sameSite: "lax" as const,
  path: "/",
};

type SessionTokens = { token: string; refreshToken: string };

/** 로그인/리프레시 성공 시 액세스·리프레시 쿠키를 응답에 심는다. */
export function setSession(res: NextResponse, data: SessionTokens): void {
  res.cookies.set(AT_COOKIE, data.token, {
    ...baseOptions,
    maxAge: maxAgeFor(data.token, 60 * 30), // 기본 30분
  });
  res.cookies.set(RT_COOKIE, data.refreshToken, {
    ...baseOptions,
    maxAge: maxAgeFor(data.refreshToken, 60 * 60 * 24 * 14), // 기본 14일
  });
}

/** 로그아웃/리프레시 실패 시 세션 쿠키를 즉시 만료시킨다. */
export function clearSession(res: NextResponse): void {
  res.cookies.set(AT_COOKIE, "", { ...baseOptions, maxAge: 0 });
  res.cookies.set(RT_COOKIE, "", { ...baseOptions, maxAge: 0 });
}
