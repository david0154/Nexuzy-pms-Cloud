import StaffPortal from '../components/StaffPortal.tsx';

export const dynamic = 'force-dynamic';

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ hotel?: string }> }) {
  const params = await searchParams;
  return <StaffPortal hotelId={params.hotel} />;
}
