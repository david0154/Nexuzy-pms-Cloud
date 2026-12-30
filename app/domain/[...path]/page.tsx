import { notFound } from 'next/navigation';
import GuestPortal from '../../components/GuestPortal.tsx';
import StaffPortal from '../../components/StaffPortal.tsx';
import { resolveHostname } from '../../../lib/domains.ts';
import { getStore } from '../../../lib/store.ts';

export const dynamic = 'force-dynamic';

export default async function CustomDomainPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const host = decodeURIComponent(path[0] || '').toLowerCase();
  const rest = path.slice(1);
  const resolved = await resolveHostname(getStore(), host);
  if (!resolved) notFound();
  if (resolved.type === 'pms') {
    return <StaffPortal hotelId={resolved.connectionId} />;
  }
  const roomIndex = rest[0] === 'room' ? 1 : -1;
  const room = roomIndex >= 0 ? decodeURIComponent(rest[roomIndex] || '') : '';
  if (!room) notFound();
  return <GuestPortal hotelId={resolved.connectionId} roomNumber={room} />;
}
