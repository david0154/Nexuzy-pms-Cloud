export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
}

export type ConnectionStatus = 'pending' | 'active' | 'suspended' | 'revoked';

export interface EnrollmentState {
  secretHash: string;
  expiresAt: string;
  usedAt?: string;
}

export interface DeviceRecord {
  id: string;
  name: string;
  secretHash: string;
  secretEnc?: string;
  status: 'active' | 'revoked';
  createdAt: string;
  lastHeartbeat?: string;
  lastIp?: string;
  agentVersion?: string;
  rotatedAt?: string;
}

export interface HotelConnection {
  id: string;
  name: string;
  hotelCode?: string;
  staffCode?: string;
  status: ConnectionStatus;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  suspendedAt?: string;
  revokedAt?: string;
  enrollment: EnrollmentState;
  devices?: DeviceRecord[];
}

export interface AdminSession {
  email: string;
  role: 'owner' | 'operator' | 'viewer';
  mfa: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface StaffSession {
  id: string;
  connectionId: string;
  pmsToken: string;
  username: string;
  displayName?: string;
  role?: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

export interface RelayRequest {
  id: string;
  connectionId: string;
  kind: 'staff' | 'guest';
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
  createdAt: string;
  expiresAt: string;
}

export interface RelayResponse {
  id: string;
  connectionId: string;
  status: number;
  headers?: Record<string, string>;
  body: unknown;
  completedAt: string;
}

export interface GuestSessionBinding {
  hotelId: string;
  stayId: string;
  createdAt: string;
  expiresAt: string;
}

export interface DomainRecord {
  hostname: string;
  connectionId: string;
  type: 'guest' | 'pms';
  status: 'pending_dns' | 'verified' | 'active' | 'revoked';
  verificationToken: string;
  dnsRecords: Array<{ type: string; name: string; value: string }>;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  activatedAt?: string;
  vercelConfigured?: boolean;
  lastError?: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target?: string;
  details?: Record<string, unknown>;
}
