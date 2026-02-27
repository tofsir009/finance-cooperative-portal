import { NextResponse } from 'next/server';
import { withAuth } from 'next-auth/middleware';

export default withAuth(
  function proxy(req) {
    const pathname = req.nextUrl.pathname;
    const token = req.nextauth.token as { mustResetPassword?: boolean } | null;

    if (
      token?.mustResetPassword &&
      !pathname.startsWith('/change-password') &&
      !pathname.startsWith('/api/auth/change-password') &&
      !pathname.startsWith('/api/auth/logout')
    ) {
      return NextResponse.redirect(new URL('/change-password', req.url));
    }

    return NextResponse.next();
  },
  {
    pages: {
      signIn: '/login',
    },
    callbacks: {
      authorized: ({ token, req }) => {
        const { pathname } = req.nextUrl;

        if (pathname.startsWith('/api/auth')) {
          return true;
        }

        // Super admin login page — public, no token required
        if (pathname === '/sa') {
          return true;
        }

        return !!token;
      },
    },
  }
);

export const config = {
  matcher: [
    // Run middleware on all paths EXCEPT Next.js internals and static assets.
    // Must use non-capturing groups (?:) — capturing groups are not allowed in
    // Next.js middleware matchers.
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp|woff|woff2|ttf|eot|mp4|pdf)$).*)',
  ],
};
