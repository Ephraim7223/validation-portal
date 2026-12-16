/** Charged amounts in naira. The frontend schedule must stay aligned with this table. */

const HUB_FEES: Record<string, number> = {
  'Innovation Hubs': 100_000,
  'Business Centers': 80_000,
  'Training Centers': 120_000,
  'Jamb Centers': 100_000,
  Startups: 100_000,
  'Creative Hubs': 100_000,
  'Agric Hub': 100_000,
  'ICT Company (Office in the State)': 200_000,
  'ICT Company (Executing Contract in the State)': 500_000,
};

const DEFAULT_HUB_FEE = 100_000;

export function hubRegistrationFee(category?: string | null): number {
  if (!category) return DEFAULT_HUB_FEE;
  return HUB_FEES[category] ?? DEFAULT_HUB_FEE;
}

export function memberRegistrationFee(role?: string | null): number {
  if (role === 'Freelancer') return 30_000;
  return 5_000;
}

export function toKobo(naira: number): number {
  return naira * 100;
}
