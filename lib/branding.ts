// Dual branding contract for the cloud guest portal.
// Platform branding is fixed. Hotel branding is relayed from the hotel's own
// PMS and cached only for a short time under that hotel's own key. It is never
// shared between hotels and never stored as a permanent cloud record.

export const PLATFORM_BRANDING = {
  name: 'Nexuzy PMS',
  attribution: 'Powered by Nexuzy PMS',
  developer: 'Developed by Nexuzy Lab',
  logo_url: '/nexuzy-pms-logo.svg'
};

export const DEFAULT_HOTEL_BRANDING = {
  name: 'Hotel',
  tagline: '',
  logo_url: null as string | null,
  logo_data_url: null as string | null,
  banner_url: null as string | null,
  primary_color: '#0f766e',
  accent_color: '#f59e0b',
  phone: null as string | null,
  reception_contact: null as string | null,
  emergency_contact: null as string | null,
  currency_symbol: '₹'
};

export interface GuestBranding {
  hotel: typeof DEFAULT_HOTEL_BRANDING;
  platform: typeof PLATFORM_BRANDING;
}

export function sanitizeColor(value: unknown, fallback: string): string {
  const text = String(value || '').trim();
  return /^#[0-9a-f]{3,8}$/i.test(text) ? text : fallback;
}

export function normalizeBranding(input: Record<string, unknown> | null | undefined): GuestBranding {
  const rawHotel = (input && (input.hotel as Record<string, unknown>)) || {};
  const hotel = {
    ...DEFAULT_HOTEL_BRANDING,
    name: String(rawHotel.name || 'Hotel').slice(0, 120),
    tagline: String(rawHotel.tagline || '').slice(0, 200),
    logo_url: rawHotel.logo_url ? String(rawHotel.logo_url).slice(0, 500) : null,
    logo_data_url: typeof rawHotel.logo_data_url === 'string' && rawHotel.logo_data_url.startsWith('data:image/')
      ? rawHotel.logo_data_url.slice(0, 700000)
      : null,
    banner_url: rawHotel.banner_url ? String(rawHotel.banner_url).slice(0, 500) : null,
    primary_color: sanitizeColor(rawHotel.primary_color, DEFAULT_HOTEL_BRANDING.primary_color),
    accent_color: sanitizeColor(rawHotel.accent_color, DEFAULT_HOTEL_BRANDING.accent_color),
    phone: rawHotel.phone ? String(rawHotel.phone).slice(0, 60) : null,
    reception_contact: rawHotel.reception_contact ? String(rawHotel.reception_contact).slice(0, 60) : null,
    emergency_contact: rawHotel.emergency_contact ? String(rawHotel.emergency_contact).slice(0, 60) : null,
    currency_symbol: String(rawHotel.currency_symbol || '₹').slice(0, 4)
  };
  return { hotel, platform: PLATFORM_BRANDING };
}
