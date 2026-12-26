import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic redirect for visitors without a session cookie. The session is
 * validated server-side on every host page/action, and the database enforces
 * Row Level Security on every query.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.get("ccl_session")?.value) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/host/:path*"],
};
