import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * 서버 사이드 인증 게이트(Edge).
 *
 * 리프레시 세션 쿠키의 존재로 보호 페이지 접근을 차단한다. 클라이언트 렌더 전에
 * 서버에서 리다이렉트하므로 '로그인 안 했는데 화면이 잠깐 보이는' 깜빡임이 없다.
 * 토큰 유효성 정밀 검증은 BFF 프록시가 담당(만료 시 refresh, 실패 시 401).
 */

const RT_COOKIE = "mv_rt";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = Boolean(req.cookies.get(RT_COOKIE)?.value);

  // 로그인 페이지: 이미 세션이 있으면 대시보드로 보낸다.
  if (pathname === "/login") {
    if (hasSession) {
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // 그 외 보호 경로: 세션이 없으면 로그인으로. '만료' 안내는 세션이 실제로
  // 끊긴 경우(프록시 401)에만 클라이언트가 붙인다 — 최초 방문에 오해를 주지 않도록.
  if (!hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // API 라우트(자체 401 처리)·정적 자원·확장자 파일은 게이트에서 제외.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.).*)"],
};
