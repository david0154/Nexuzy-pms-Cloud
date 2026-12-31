import GuestPortal from '../../../../components/GuestPortal.tsx';

export const dynamic = 'force-dynamic';

// Native PMS Internet Room QR links use:
// /g/<hotelConnectionId>/room/<roomNumber>?t=<permanentRoomToken>
export default async function GuestRoomQrPage({
  params
}: {
  params: Promise<{ hotel: string; room: string }>;
}) {
  const { hotel, room } = await params;
  return <GuestPortal hotelId={decodeURIComponent(hotel)} roomNumber={decodeURIComponent(room)} />;
}
