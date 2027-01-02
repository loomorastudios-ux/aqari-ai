export type AgeGateStatus = 'unknown' | 'unconfirmed' | 'confirmed';

export interface PendingGuestAge {
  dob: string;
  birthYear: number;
  acceptedAt: string;
  isUnder18?: boolean;
}

const PENDING_GUEST_AGE_KEY = 'darzoniq_pending_guest_age_v1';

export function computeAgeFromDob(
  dob: string,
  now: Date = new Date()
): {
  valid: boolean;
  birthYear?: number;
  age?: number;
  isAdult?: boolean;
  error?: string;
} {
  const normalized = String(dob || '')
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const match = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { valid: false, error: 'Enter date of birth in YYYY-MM-DD format.' };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dobDate = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isFinite(dobDate.getTime()) ||
    dobDate.getUTCFullYear() !== year ||
    dobDate.getUTCMonth() !== month - 1 ||
    dobDate.getUTCDate() !== day ||
    year < 1900 ||
    dobDate.getTime() > now.getTime()
  ) {
    return { valid: false, error: 'Please enter a valid past date of birth.' };
  }
  let age = now.getUTCFullYear() - year;
  const monthDiff = now.getUTCMonth() - (month - 1);
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
    age -= 1;
  }
  return {
    valid: true,
    birthYear: year,
    age,
    isAdult: age >= 18,
  };
}

export function resolveServerAgeGateStatus(payload: {
  birthYear?: number | null;
  ageConfirmedAt?: string | null;
  underageBlocked?: boolean | null;
  ageRequired?: boolean | null;
}): AgeGateStatus {
  const by = payload?.birthYear;
  const confirmed = Boolean(
    typeof by === 'number' &&
      Number.isFinite(by) &&
      by >= 1900 &&
      Boolean(payload?.ageConfirmedAt) &&
      !payload?.underageBlocked &&
      payload?.ageRequired !== true
  );
  return confirmed ? 'confirmed' : 'unconfirmed';
}

export function savePendingGuestAge(record: PendingGuestAge): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_GUEST_AGE_KEY, JSON.stringify(record));
  } catch {}
}

export function loadPendingGuestAge(): PendingGuestAge | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_GUEST_AGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingGuestAge> | null;
    if (!parsed || typeof parsed.dob !== 'string' || !parsed.acceptedAt) return null;
    const check = computeAgeFromDob(parsed.dob);
    if (!check.valid || typeof check.birthYear !== 'number') {
      window.sessionStorage.removeItem(PENDING_GUEST_AGE_KEY);
      return null;
    }
    return {
      dob: parsed.dob,
      birthYear: check.birthYear,
      acceptedAt: String(parsed.acceptedAt),
      isUnder18: !check.isAdult || Boolean(parsed.isUnder18),
    };
  } catch {
    return null;
  }
}

export function clearPendingGuestAge(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_GUEST_AGE_KEY);
  } catch {}
}
