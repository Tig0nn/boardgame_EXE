import React, { useCallback, useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  applyMergedLicenseToSnapshot,
  detectProgressConflict,
  hasMeaningfulProgress,
  type CloudSaveBundle,
} from '../../../src/game/cloud-sync.ts'
import type { ProLicenseRecord } from '../../../src/game/entitlements.ts'
import { fetchMyProEntitlement } from '../utils/proApi'
import {
  AuthContext,
  type AuthContextValue,
  type CloudSyncStatus,
  type PendingSaveConflict,
} from './authContext'
import {
  extractCloudProfile,
  fetchCloudProgress,
  pushCloudProgress,
  upsertCloudProfile,
  type CloudProfile,
} from './cloudSync'
import {
  getSupabaseClient,
  isSupabaseAuthConfigured,
  signInWithGoogle as startGoogleOAuth,
  signOutGoogle,
} from './supabaseClient'

interface AuthProviderProps {
  children: React.ReactNode
  readLocalBundle: () => CloudSaveBundle
  applySyncedBundle: (bundle: CloudSaveBundle, mergedLicense: ProLicenseRecord | null) => void
  onLicenseUpdated: (license: ProLicenseRecord | null) => void
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  readLocalBundle,
  applySyncedBundle,
  onLicenseUpdated,
}) => {
  const configured = isSupabaseAuthConfigured()
  const [loading, setLoading] = useState(configured)
  const [user, setUser] = useState<CloudProfile | null>(null)
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle')
  const [syncError, setSyncError] = useState<string | null>(null)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null)
  const [pendingConflict, setPendingConflict] = useState<PendingSaveConflict | null>(null)

  const readLocalRef = useRef(readLocalBundle)
  const applySyncedRef = useRef(applySyncedBundle)
  const licenseUpdatedRef = useRef(onLicenseUpdated)
  const syncedUserIdRef = useRef<string | null>(null)
  const pushTimerRef = useRef<number | null>(null)

  useEffect(() => {
    readLocalRef.current = readLocalBundle
    applySyncedRef.current = applySyncedBundle
    licenseUpdatedRef.current = onLicenseUpdated
  })

  const runInitialSyncForUser = useCallback(async (supaUser: User) => {
    const profile = extractCloudProfile(supaUser)
    const expectedUserId = supaUser.id
    licenseUpdatedRef.current(null)
    setPendingConflict(null)
    setUser(profile)
    setSyncStatus('syncing')
    setSyncError(null)

    try {
      void upsertCloudProfile(profile).catch(() => { /* Bỏ qua lỗi ghi profile phụ */ })

      const [cloudBundle, myPro] = await Promise.all([
        fetchCloudProgress(supaUser.id),
        fetchMyProEntitlement().catch(() => null),
      ])

      if(syncedUserIdRef.current !== expectedUserId) return
      const localBundle = readLocalRef.current()
      const mergedLicense = myPro?.license ?? null
      licenseUpdatedRef.current(mergedLicense)

      if (detectProgressConflict(localBundle, cloudBundle)) {
        if (mergedLicense) {
          licenseUpdatedRef.current(mergedLicense)
        }
        setPendingConflict({
          local: localBundle,
          cloud: cloudBundle!,
          mergedLicense,
        })
        setSyncStatus('idle')
        return
      }

      if (cloudBundle && hasMeaningfulProgress(cloudBundle)) {
        applySyncedRef.current(cloudBundle, mergedLicense)
        const syncedAt = cloudBundle.updatedAt ?? new Date().toISOString()
        setLastSyncedAt(syncedAt)
        setSyncStatus('synced')
        return
      }

      if (hasMeaningfulProgress(localBundle)) {
        const mergedBundle: CloudSaveBundle = {
          masterSnapshot: applyMergedLicenseToSnapshot(
            localBundle.masterSnapshot,
            mergedLicense,
            !import.meta.env.DEV,
          ),
          chapter1Save: localBundle.chapter1Save,
        }
        applySyncedRef.current(mergedBundle, mergedLicense)
        const pushedAt = await pushCloudProgress(supaUser.id, mergedBundle)
        setLastSyncedAt(pushedAt)
        setSyncStatus('synced')
        return
      }

      if (mergedLicense) {
        licenseUpdatedRef.current(mergedLicense)
      }
      setSyncStatus('synced')
    } catch (err) {
      setSyncStatus('error')
      setSyncError(err instanceof Error ? err.message : 'Không thể đồng bộ dữ liệu Cloud.')
    }
  }, [])

  useEffect(() => {
    const client = getSupabaseClient()
    if (!client) return

    let mounted = true

    const handleSessionUser = (sessionUser: User | null) => {
      if (!mounted) return
      if (!sessionUser) {
        licenseUpdatedRef.current(null)
        syncedUserIdRef.current = null
        setUser(null)
        setPendingConflict(null)
        setSyncStatus('idle')
        setLoading(false)
        return
      }
      setLoading(false)
      if (syncedUserIdRef.current !== sessionUser.id) {
        syncedUserIdRef.current = sessionUser.id
        void runInitialSyncForUser(sessionUser)
      }
    }

    void client.auth.getSession().then(({ data }) => {
      handleSessionUser(data.session?.user ?? null)
    })

    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      handleSessionUser(session?.user ?? null)
    })

    return () => {
      mounted = false
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current)
      }
      subscription.subscription.unsubscribe()
    }
  }, [runInitialSyncForUser])

  const signInWithGoogle = useCallback(async () => {
    setSyncError(null)
    await startGoogleOAuth()
  }, [])

  const signOut = useCallback(async () => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current)
      pushTimerRef.current = null
    }
    licenseUpdatedRef.current(null)
    await signOutGoogle()
    syncedUserIdRef.current = null
    setUser(null)
    setPendingConflict(null)
    setSyncStatus('idle')
    setSyncError(null)
    setLastSyncedAt(null)
  }, [])

  const syncNow = useCallback(async () => {
    if (!user || pendingConflict) return
    setSyncStatus('syncing')
    setSyncError(null)
    try {
      const localBundle = readLocalRef.current()
      const myPro = await fetchMyProEntitlement().catch(() => null)
      if(syncedUserIdRef.current !== user.id) return
      const mergedLicense = myPro?.license ?? null
      licenseUpdatedRef.current(mergedLicense)
      const nextBundle: CloudSaveBundle = {
        masterSnapshot: applyMergedLicenseToSnapshot(
          localBundle.masterSnapshot,
          mergedLicense,
          !import.meta.env.DEV,
        ),
        chapter1Save: localBundle.chapter1Save,
      }
      if (mergedLicense) {
        licenseUpdatedRef.current(mergedLicense)
      }
      const pushedAt = await pushCloudProgress(user.id, nextBundle)
      setLastSyncedAt(pushedAt)
      setSyncStatus('synced')
    } catch (err) {
      setSyncStatus('error')
      setSyncError(err instanceof Error ? err.message : 'Đồng bộ lên Cloud thất bại.')
    }
  }, [user, pendingConflict])

  const resolveConflict = useCallback(
    async (choice: 'cloud' | 'local') => {
      if (!user || !pendingConflict) return
      setSyncStatus('syncing')
      setSyncError(null)
      try {
        const expectedUserId=user.id
        const myPro=await fetchMyProEntitlement().catch(()=>null)
        if(syncedUserIdRef.current!==expectedUserId)return
        const verifiedLicense=myPro?.license??null
        licenseUpdatedRef.current(verifiedLicense)
        const chosen = choice === 'cloud' ? pendingConflict.cloud : pendingConflict.local
        const mergedBundle: CloudSaveBundle = {
          masterSnapshot: applyMergedLicenseToSnapshot(
            chosen.masterSnapshot,
            verifiedLicense,
            !import.meta.env.DEV,
          ),
          chapter1Save: chosen.chapter1Save,
        }
        applySyncedRef.current(mergedBundle, verifiedLicense)
        const pushedAt = await pushCloudProgress(user.id, mergedBundle)
        setPendingConflict(null)
        setLastSyncedAt(pushedAt)
        setSyncStatus('synced')
      } catch (err) {
        setSyncStatus('error')
        setSyncError(err instanceof Error ? err.message : 'Không thể lưu bản đã chọn lên Cloud.')
      }
    },
    [user, pendingConflict],
  )

  const scheduleCloudPush = useCallback(
    (bundleOverride?: CloudSaveBundle) => {
      if (!user || pendingConflict) return
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current)
      }
      const targetUserId = user.id
      pushTimerRef.current = window.setTimeout(() => {
        pushTimerRef.current = null
        if(syncedUserIdRef.current!==targetUserId)return
        const bundle = bundleOverride ?? readLocalRef.current()
        setSyncStatus('syncing')
        void pushCloudProgress(targetUserId, bundle)
          .then((pushedAt) => {
            setLastSyncedAt(pushedAt)
            setSyncStatus('synced')
          })
          .catch((err) => {
            setSyncStatus('error')
            setSyncError(err instanceof Error ? err.message : 'Lỗi tự động lưu Cloud.')
          })
      }, 1500)
    },
    [user, pendingConflict],
  )

  const value: AuthContextValue = {
    configured,
    loading,
    user,
    syncStatus,
    syncError,
    lastSyncedAt,
    pendingConflict,
    signInWithGoogle,
    signOut,
    resolveConflict,
    syncNow,
    scheduleCloudPush,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
