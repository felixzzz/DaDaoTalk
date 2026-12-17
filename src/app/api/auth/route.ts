import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  AUTH_COOKIE_MAX_AGE,
  AUTH_COOKIE_NAME,
  createAuthToken,
  isAuthEnabled,
  verifyAuthToken,
  verifyOperatorPin,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  pin: z.string().trim().min(1, "PIN operator wajib diisi."),
});

export async function GET(request: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.json({
      authRequired: false,
      authenticated: true,
    });
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const authenticated = await verifyAuthToken(token);

  return NextResponse.json({
    authRequired: true,
    authenticated,
  });
}

export async function POST(request: NextRequest) {
  try {
    if (!isAuthEnabled()) {
      return NextResponse.json({
        ok: true,
        authRequired: false,
        authenticated: true,
      });
    }

    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "PIN operator tidak valid.",
        },
        { status: 400 }
      );
    }

    if (!verifyOperatorPin(parsed.data.pin)) {
      return NextResponse.json(
        { error: "PIN operator salah. Silakan coba lagi." },
        { status: 401 }
      );
    }

    const token = await createAuthToken();
    const response = NextResponse.json({
      ok: true,
      authRequired: true,
      authenticated: true,
    });

    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: AUTH_COOKIE_MAX_AGE,
    });

    return response;
  } catch (error) {
    console.error("POST /api/auth error:", error);
    return NextResponse.json(
      { error: "Gagal memproses autentikasi operator." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
