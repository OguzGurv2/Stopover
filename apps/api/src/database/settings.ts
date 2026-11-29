import { todayInTimeZone } from '@stopover/domain';

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? 'postgresql://stopover:stopover@127.0.0.1:5432/stopover';
}

export function bookingDate(now = new Date()): string {
  return todayInTimeZone(now, 'UTC');
}

export function sqlDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
