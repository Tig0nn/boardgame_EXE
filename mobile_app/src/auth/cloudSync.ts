import type { User } from '@supabase/supabase-js'
import {
  getHighestChapterNumber,
  getWalletCashForSync,
  type CloudSaveBundle,
} from '../../../src/game/cloud-sync.ts'
import type { MasterSessionSnapshot } from '../../../src/game/master-session.ts'
import { getSupabaseClient } from './supabaseClient'

export interface CloudProfile {
  id: string
  email: string | null
  displayName: string
  avatarUrl: string | null
}

export function extractCloudProfile(user: User): CloudProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const rawName =
    typeof meta.full_name === 'string' && meta.full_name.trim()
      ? meta.full_name.trim()
      : typeof meta.name === 'string' && meta.name.trim()
        ? meta.name.trim()
        : typeof user.email === 'string' && user.email.includes('@')
          ? user.email.split('@')[0]
          : 'Người chơi PlayBoard'
  const rawAvatar =
    typeof meta.avatar_url === 'string' && meta.avatar_url.trim()
      ? meta.avatar_url.trim()
      : typeof meta.picture === 'string' && meta.picture.trim()
        ? meta.picture.trim()
        : null

  return {
    id: user.id,
    email: user.email ?? null,
    displayName: rawName,
    avatarUrl: rawAvatar,
  }
}

export async function upsertCloudProfile(profile: CloudProfile): Promise<void> {
  const client = getSupabaseClient()
  if (!client) return
  await client.from('profiles').upsert(
    {
      id: profile.id,
      display_name: profile.displayName,
      avatar_url: profile.avatarUrl,
      email: profile.email,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  )
}

export async function fetchCloudProgress(userId: string): Promise<CloudSaveBundle | null> {
  const client = getSupabaseClient()
  if (!client) return null

  const { data, error } = await client
    .from('user_progress')
    .select('master_snapshot, chapter1_save, updated_at')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message || 'Không thể tải tiến độ từ Cloud.')
  }
  if (!data || !data.master_snapshot || typeof data.master_snapshot !== 'object') {
    return null
  }

  return {
    masterSnapshot: data.master_snapshot as MasterSessionSnapshot,
    chapter1Save: typeof data.chapter1_save === 'string' ? data.chapter1_save : null,
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined,
  }
}

export async function pushCloudProgress(
  userId: string,
  bundle: CloudSaveBundle,
): Promise<string> {
  const client = getSupabaseClient()
  if (!client) return new Date().toISOString()

  const updatedAt = new Date().toISOString()
  const { error } = await client.from('user_progress').upsert(
    {
      user_id: userId,
      schema_version: bundle.masterSnapshot.schemaVersion ?? 1,
      master_snapshot: bundle.masterSnapshot,
      chapter1_save: bundle.chapter1Save,
      highest_chapter: getHighestChapterNumber(bundle.masterSnapshot),
      wallet_cash: getWalletCashForSync(bundle.masterSnapshot),
      updated_at: updatedAt,
    },
    { onConflict: 'user_id' },
  )

  if (error) {
    throw new Error(error.message || 'Không thể lưu tiến độ lên Cloud.')
  }
  return updatedAt
}
