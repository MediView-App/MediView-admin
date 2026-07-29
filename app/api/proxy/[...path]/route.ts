import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { AT_COOKIE, RT_COOKIE, backendUrl, setSession, clearSession } from "@/lib/session";

/**
 * BFF 프록시. 클라이언트의 모든 백엔드 호출을 같은 오리진으로 받아,
 * HttpOnly 쿠키의 액세스 토큰을 Authorization 헤더로 붙여 백엔드에 중계한다.
 *
 * 401(액세스 만료) 시 리프레시를 '1회'만 시도하고 원요청을 그대로 재생한다.
 * 리프레시가 회전 토큰을 돌려주므로 액세스·리프레시 쿠키를 함께 갱신한다.
 * 리프레시 실패 시 쿠키를 정리하고 { expired: true } 401 을 돌려준다
 * (클라이언트는 이를 받아 /login?expired=1 로 이동).
 */

type Rotated = { token: string; refreshToken: string };

async function rotate(refreshToken: string): Promise<Rotated | null> {
  try {
    const r = await fetch(`${backendUrl()}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });
    const p = await r.json().catch(() => null);
    if (r.ok && p?.data?.token && p?.data?.refreshToken) {
      return { token: p.data.token, refreshToken: p.data.refreshToken };
    }
  } catch {
    // 네트워크 오류 등 → 갱신 실패로 처리.
  }
  return null;
}

function forward(
  req: NextRequest,
  target: string,
  search: string,
  accessToken: string | null,
  bodyText: string,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const ct = req.headers.get("content-type");
  if (ct) headers["Content-Type"] = ct;
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  return fetch(`${backendUrl()}/${target}${search}`, {
    method: req.method,
    headers,
    body: bodyText ? bodyText : undefined,
    cache: "no-store",
  });
}

/** 백엔드 응답을 그대로(상태·본문·컨텐츠타입) 통과시키는 NextResponse 생성. */
async function passThrough(res: Response): Promise<NextResponse> {
  const buf = await res.arrayBuffer();
  const headers = new Headers();
  const ct = res.headers.get("content-type");
  if (ct) headers.set("content-type", ct);
  const cd = res.headers.get("content-disposition");
  if (cd) headers.set("content-disposition", cd);
  return new NextResponse(buf, { status: res.status, headers });
}

async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await ctx.params;
  const target = path.join("/"); // 예: "api/organizations"
  const search = req.nextUrl.search;
  const bodyText =
    req.method === "GET" || req.method === "HEAD" ? "" : await req.text();

  const at = req.cookies.get(AT_COOKIE)?.value ?? null;
  const rt = req.cookies.get(RT_COOKIE)?.value ?? null;

  if (!at && !rt) {
    return NextResponse.json(
      { message: "인증이 필요합니다.", expired: true },
      { status: 401 },
    );
  }

  let res = await forward(req, target, search, at, bodyText);

  // 액세스 만료 → 리프레시 1회 후 재생.
  if (res.status === 401 && rt) {
    const rotated = await rotate(rt);
    if (!rotated) {
      const out = NextResponse.json(
        { message: "세션이 만료되었습니다. 다시 로그인해 주세요.", expired: true },
        { status: 401 },
      );
      clearSession(out);
      return out;
    }
    res = await forward(req, target, search, rotated.token, bodyText);
    const out = await passThrough(res);
    setSession(out, rotated);
    return out;
  }

  return passThrough(res);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
