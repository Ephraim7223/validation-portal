import { BadRequestException } from '@nestjs/common';

export function normalizeStaffTypes(values: unknown): string[] {
  const list = Array.isArray(values) ? values : [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    const value = String(raw || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (value.length < 2 || value.length > 60) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length >= 40) break;
  }
  return result;
}

export function normalizeStaffType(value?: string | null): string {
  const next = String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!next) return '';
  if (next.length < 2 || next.length > 60) {
    throw new BadRequestException('Staff type must be 2 to 60 characters');
  }
  return next;
}

export function mergeStaffType(existing: unknown, staffType: string): string[] {
  return normalizeStaffTypes([
    ...(Array.isArray(existing) ? existing : []),
    staffType,
  ]);
}
