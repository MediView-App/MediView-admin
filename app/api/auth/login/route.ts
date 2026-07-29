import { NextResponse } from "next/server";
import { backendUrl, setSession } from "@/lib/session";

/**
 * 관리자 로그인(BFF). 자격증명을 백엔드에 중계하고, 성공 시 토큰을
 * HttpOnly 쿠키로 심는다. 토큰은 응답 본문에 절대 노출하지 않는다.
 */
export async function POST(req: Request) {
  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const email = (body.email || "").trim();
  const password = body.password || "";
  if (!email || !password) {
    return NextResponse.json({ message: "이메일과 비밀번호를 입력하세요." }, { status: 400 });
  }

  let backendRes: Response;
  try {
    backendRes = await fetch(`${backendUrl()}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ message: "서버에 연결할 수 없습니다." }, { status: 502 });
  }

  const payload = await backendRes.json().catch(() => null);
  if (!backendRes.ok || !payload?.data) {
    return NextResponse.json(
      { message: payload?.message || "이메일 또는 비밀번호가 올바르지 않습니다." },
      { status: backendRes.status === 401 ? 401 : 400 },
    );
  }

  const data = payload.data as { token: string; refreshToken: string; role: string };
  // 관리자만 콘솔에 진입할 수 있다. 다른 역할은 세션을 만들지 않는다.
  if (data.role !== "ADMIN") {
    return NextResponse.json({ message: "관리자 계정만 접근할 수 있습니다." }, { status: 403 });
  }

  const res = NextResponse.json({ ok: true });
  setSession(res, data);
  return res;
}
