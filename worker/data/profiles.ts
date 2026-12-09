import type { ProfileRow, UpdateProfileInput } from '../types';
import { requireCurrency, requireLocale, requireText } from './validation';

export async function getProfile(db: D1Database, viewerId: string): Promise<ProfileRow> {
  const profile = await db
    .prepare('SELECT * FROM profiles WHERE viewer_id = ?')
    .bind(viewerId)
    .first<ProfileRow>();

  if (!profile) throw new Error('Profile was not found.');
  return profile;
}

export async function getDemoProfile(db: D1Database, viewerId: string): Promise<ProfileRow | null> {
  return db
    .prepare(
      `SELECT p.* FROM profiles p
       WHERE p.viewer_id = ?
         AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p.viewer_id)`,
    )
    .bind(viewerId)
    .first<ProfileRow>();
}

export async function updateProfile(
  db: D1Database,
  viewerId: string,
  input: UpdateProfileInput,
): Promise<ProfileRow> {
  const currency = requireCurrency(input.defaultCurrency);
  const displayName = requireText(input.displayName, 'Display name', 60);
  const locale = requireLocale(input.locale);

  await db
    .prepare(
      `UPDATE profiles SET display_name = ?, base_currency = ?, locale = ?
       WHERE viewer_id = ?`,
    )
    .bind(displayName, currency, locale, viewerId)
    .run();

  return getProfile(db, viewerId);
}
