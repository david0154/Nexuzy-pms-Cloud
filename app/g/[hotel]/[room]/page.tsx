import GuestPortal from '../../../components/GuestPortal.tsx';

export const dynamic = 'force-dynamic';

export default async function GuestRoomPage({ params }: { params: Promise<{ hotel: string; room: string }> }) {
  const { hotel, room } = await params;
  return <GuestPortal hotelId={hotel} roomNumber={decodeURIComponent(room)} />;
}
