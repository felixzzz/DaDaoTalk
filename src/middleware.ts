import { NextRequest, NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  isAuthEnabled,
  verifyAuthToken,
} from "@/lib/auth";

const PUBLIC_SESSION_GET_RE = /^\/api\/sessions\/[^/]+$/;
const PUBLIC_SESSION_STREAM_RE = /^\/api\/sessions\/[^/]+\/stream$/;
const PROTECTED_SESSION_RECORDINGS_RE =
  /^\/api\/sessions\/[^/]+\/recordings(\/.*)?$/;

function isAlwaysAllowedPath(pathname: string, method: string): boolean {
  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/room" ||
    pathname.startsWith("/room/") ||
    pathname === "/projector" ||
    pathname.startsWith("/projector/") ||
    pathname === "/api/auth" ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/api/rooms" ||
    pathname.startsWith("/api/rooms/")
  ) {
    return true;
  }

  if (
    (method === "GET" || method === "HEAD") &&
    (PUBLIC_SESSION_GET_RE.test(pathname) ||
      PUBLIC_SESSION_STREAM_RE.test(pathname))
  ) {
    return true;
  }

  return false;
}

function isProtectedOperatorPage(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/session" ||
    pathname.startsWith("/session/") ||
    pathname === "/companion" ||
    pathname.startsWith("/companion/") ||
    pathname === "/video" ||
    pathname.startsWith("/video/") ||
    pathname === "/glossary" ||
    pathname.startsWith("/glossary/") ||
    pathname === "/settings" ||
    pathname.startsWith("/settings/") ||
    pathname === "/guide" ||
    pathname.startsWith("/guide/") ||
    pathname === "/test-scribe" ||
    pathname.startsWith("/test-scribe/")
  );
}

function isProtectedApiRoute(pathname: string, method: string): boolean {
  if (!pathname.startsWith("/api/")) return false;
  if (PROTECTED_SESSION_RECORDINGS_RE.test(pathname)) {
    return true;
  }
  if (pathname === "/api/settings" || pathname.startsWith("/api/settings/")) {
    return true;
  }
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
}

export async function middleware(request: NextRequest) {
  if (!isAuthEnabled()) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  const method = request.method.toUpperCase();

  if (isAlwaysAllowedPath(pathname, method)) {
    return NextResponse.next();
  }

  const protectApi = isProtectedApiRoute(pathname, method);
  const protectPage = !protectApi && isProtectedOperatorPage(pathname);

  if (!protectApi && !protectPage) {
    return NextResponse.next();
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const authenticated = await verifyAuthToken(token);

  if (authenticated) {
    return NextResponse.next();
  }

  if (protectApi) {
    return NextResponse.json(
      { error: "Autentikasi operator diperlukan." },
      { status: 401 }
    );
  }

  const loginUrl = new URL("/login", request.url);
  const nextPath = `${pathname}${search}`;
  loginUrl.searchParams.set("next", nextPath);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
