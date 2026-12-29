export function inviteStatus(row: {
  usedAt: Date | null;
  expiresAt: Date | null;
}): "used" | "expired" | "active" {
  if (row.usedAt) return "used";
  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return "expired";
  return "active";
}

export interface InviteSummary {
  id: string;
  code: string;
  role: string;
  email: string | null;
  expiresAt: string | null;
  usedAt: string | null;
  createdAt: string;
  status: "used" | "expired" | "active";
}

export function toInviteSummary(row: {
  id: string;
  code: string;
  role: string;
  email: string | null;
  expiresAt: Date | null;
  usedAt: Date | null;
  createdAt: Date;
}): InviteSummary {
  return {
    id: row.id,
    code: row.code,
    role: row.role,
    email: row.email,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    usedAt: row.usedAt ? row.usedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    status: inviteStatus(row),
  };
}
