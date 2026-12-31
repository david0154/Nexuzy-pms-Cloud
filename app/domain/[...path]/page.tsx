import { notFound } from 'next/navigation';
import GuestPortal from '../../components/GuestPortal.tsx';
import StaffPortal from '../../components/StaffPortal.tsx';
import { resolveHostname } from '../../../lib/domains.ts';
import { getStore } from '../../../lib/store.ts';

export const dynamic = 'force-dynamic';

export default async function CustomDomainPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const host = decodeURIComponent(path[0] || '').toLowerCase();
  const rest = path.slice(1).map((part) => decodeURIComponent(part));
  const resolved = await resolveHostname(getStore(), host);
  if (!resolved) notFound();

  if (resolved.type === 'pms') {
    // A staff custom domain always opens the staff portal. API requests are
    // handled by their normal /api routes and are host-bound in the API layer.
    return <StaffPortal hotelId={resolved.connectionId} />;
  }

  // Support both custom-domain QR formats:
  //   https://guest.hotel.com/room/101?t=...
  //   https://guest.hotel.com/g/<connectionId>/101?t=...
  // The second format is used by older PMS QR links and by the shared guest
  // portal. Never allow its embedded hotel ID to override the domain mapping.
  let room = '';
  if (rest[0] === 'room' && rest[1]) {
    room = rest[1];
  } else if (rest[0] === 'g' && rest[1] === resolved.connectionId && rest[2]) {
    room = rest[2];
  } else if (rest.length === 1 && rest[0] !== 'g') {
    // Keep simple room-number links working for existing hotel QR codes.
    room = rest[0];
  }

  if (!room) notFound();
  return <GuestPortal hotelId={resolved.connectionId} roomNumber={room} />;
}
