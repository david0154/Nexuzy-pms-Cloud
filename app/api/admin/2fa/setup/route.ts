import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { fail, requireAdmin, store } from '../../../../../lib/http.ts';
import { beginTotpSetup } from '../../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { session } = await requireAdmin(store(), req);
    const result = await beginTotpSetup(store(), session);
    const qr_data_url = await QRCode.toDataURL(result.otpauth, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 280
    });
    return NextResponse.json({ success: true, ...result, qr_data_url });
  } catch (err) {
    return fail(err);
  }
}
