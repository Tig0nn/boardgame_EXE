import { createContext, useContext } from 'react'
import type { CloudSaveBundle } from '../../../src/game/cloud-sync.ts'
import type { ProLicenseRecord } from '../../../src/game/entitlements.ts'
import type { CloudProfile } from './cloudSync'

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

export interface PendingSaveConflict {
  local: CloudSaveBundle
  cloud: CloudSaveBundle
  mergedLicense: ProLicenseRecord | null
}

export interface AuthContextValue {
  configured: boolean
  loading: boolean
  user: CloudProfile | null
  syncStatus: CloudSyncStatus
  syncError: string | null
  lastSyncedAt: string | null
  pendingConflict: PendingSaveConflict | null
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  resolveConflict: (choice: 'cloud' | 'local') => Promise<void>
  syncNow: () => Promise<void>
  scheduleCloudPush: (bundle?: CloudSaveBundle) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext)
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider')
  }
  return ctx
}
