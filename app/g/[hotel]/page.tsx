import GuestPortal from '../../components/GuestPortal.tsx';

export const dynamic = 'force-dynamic';

// The shared guest URL identifies the hotel. The room and active stay are
// resolved securely from the QR token supplied in the query string.
export default async function GuestHotelPage({ params }: { params: Promise<{ hotel: string }> }) {
  const { hotel } = await params;
  return <GuestPortal hotelId={decodeURIComponent(hotel)} roomNumber="" />;
}
