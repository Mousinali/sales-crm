import { NextResponse, type NextRequest } from "next/server";

// Only passes the page path on to Server Components, so requireUser() can
// enforce per-user menu access (src/lib/auth/menus.ts). Always overwritten
// here, so a client can't send its own value for a page request.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // Pages only: skip API routes, every Next internal (incl. the dev HMR
  // socket — proxying it broke hot reload into full-page reload loops) and
  // static files (anything with a dot).
  matcher: ["/((?!api|_next|__nextjs|.*\\..*).*)"],
};
