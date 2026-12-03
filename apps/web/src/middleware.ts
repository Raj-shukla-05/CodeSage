import { NextResponse, type NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

// Cheap cookie check for redirects only; API routes and pages still verify the session.
export function middleware(req: NextRequest) {
  const signedIn = Boolean(getSessionCookie(req));
  const { pathname } = req.nextUrl;
  const isAuthPage = pathname === '/login' || pathname === '/register';

  if (!signedIn && !isAuthPage) {
    const url = new URL('/login', req.url);
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }
  if (signedIn && isAuthPage) return NextResponse.redirect(new URL('/app', req.url));
  return NextResponse.next();
}

export const config = { matcher: ['/app/:path*', '/review/:path*', '/login', '/register'] };
