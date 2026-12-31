import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function baseHosts(): string[] {
  const configured = (process.env.CLOUD_BASE_HOSTS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([
    ...configured,
    'cloudpms.nexuzy.in',
    'apipms.nexuzy.in',
    'guest.nexuzy.in',
    'cloudpms.devilone.in',
    'apipms.devilone.in',
    'guest.devilone.in'
  ])];
}

export function middleware(req: NextRequest) {
  const host = String(req.headers.get('host') || '').split(':')[0].toLowerCase();
  if (!host) return NextResponse.next();
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app') || baseHosts().includes(host)) {
    return NextResponse.next();
  }
  const pathname = req.nextUrl.pathname;
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/staff') ||
    pathname.startsWith('/domain/') ||
    pathname === '/logo.png' ||
    pathname === '/favicon.png' ||
    pathname === '/nexuzy.ico' ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }
  const url = req.nextUrl.clone();
  url.pathname = `/domain/${host}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)']
};
