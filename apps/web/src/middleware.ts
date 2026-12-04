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
    // An invite link sends new people straight to sign-up instead of sign-in.
    if (pathname.startsWith('/accept-invitation/')) url.pathname = '/register';
    return NextResponse.redirect(url);
  }
  if (signedIn && isAuthPage) {
    const next = req.nextUrl.searchParams.get('next');
    const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
    return NextResponse.redirect(new URL(target, req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ['/app/:path*', '/review/:path*', '/accept-invitation/:path*', '/login', '/register'] };
