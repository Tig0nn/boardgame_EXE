import { CHAPTERS, type ChapterId } from '../data/chapters.ts'
import { Entitlements, type ProLicenseRecord } from './entitlements.ts'
import type { MasterSessionSnapshot } from './master-session.ts'

export interface CloudSaveBundle {
  masterSnapshot: MasterSessionSnapshot
  chapter1Save: string | null
  updatedAt?: string
}

export interface SaveSummary {
  highestChapter: number
  highestChapterTitle: string
  completedChapters: number
  walletCash: number
  hasPro: boolean
  proExpiresAt: number | null
}

function chapterOrderNumber(chapterId: string): number {
  const idx = CHAPTERS.findIndex(ch => ch.id === chapterId)
  return idx >= 0 ? idx + 1 : 1
}

export function getHighestChapterNumber(snapshot: MasterSessionSnapshot): number {
  let highest = chapterOrderNumber(snapshot.activeChapterId)
  for (const [id, progress] of Object.entries(snapshot.chapters)) {
    if (progress.status === 'completed' || progress.status === 'in-progress' || progress.progress > 0) {
      highest = Math.max(highest, chapterOrderNumber(id))
    }
  }
  return highest
}

export function getWalletCashForSync(snapshot: MasterSessionSnapshot): number {
  const raw = snapshot.wallet?.cash
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 50_000_000
}

export function hasMeaningfulProgress(bundle: CloudSaveBundle): boolean {
  if (typeof bundle.chapter1Save === 'string' && bundle.chapter1Save.trim().length > 0) {
    return true
  }
  const snap = bundle.masterSnapshot
  if (snap.activeChapterId !== 'chapter-1') return true
  if (snap.learnedConcepts.length > 0) return true

  for (const progress of Object.values(snap.chapters)) {
    if (progress.status !== 'not-started' || progress.progress > 0 || progress.checkpoint !== undefined) {
      return true
    }
  }

  if (
    snap.wallet &&
    (snap.wallet.cash !== 50_000_000 ||
      snap.wallet.debt !== 0 ||
      snap.wallet.sourceChapterId !== null ||
      Object.keys(snap.wallet.chapterBalances).length > 0)
  ) {
    return true
  }

  return false
}

function normalizedComparableProgress(bundle: CloudSaveBundle): string {
  const snap = bundle.masterSnapshot
  const chapters = Object.keys(snap.chapters)
    .sort()
    .map(key => {
      const ch = snap.chapters[key]
      return {
        key,
        status: ch?.status ?? 'not-started',
        progress: Number((ch?.progress ?? 0).toFixed(3)),
        checkpoint: ch?.checkpoint ?? null,
      }
    })
  return JSON.stringify({
    activeChapterId: snap.activeChapterId,
    chapters,
    learnedConcepts: [...snap.learnedConcepts].sort(),
    wallet: snap.wallet ?? null,
    chapter1Save: bundle.chapter1Save ?? null,
  })
}

export function detectProgressConflict(
  localBundle: CloudSaveBundle,
  cloudBundle: CloudSaveBundle | null,
): boolean {
  if (!cloudBundle) return false
  if (!hasMeaningfulProgress(localBundle) || !hasMeaningfulProgress(cloudBundle)) {
    return false
  }
  return normalizedComparableProgress(localBundle) !== normalizedComparableProgress(cloudBundle)
}

export function mergeProEntitlement(
  localLicense: ProLicenseRecord | null | undefined,
  cloudLicense: ProLicenseRecord | null | undefined,
  now = Date.now(),
): ProLicenseRecord | null {
  const localValid = Entitlements.isLicenseLocallyValid(localLicense, now) ? localLicense : null
  const cloudValid = Entitlements.isLicenseLocallyValid(cloudLicense, now) ? cloudLicense : null
  if (localValid && cloudValid) {
    return cloudValid.expiresAt >= localValid.expiresAt ? { ...cloudValid } : { ...localValid }
  }
  return cloudValid ? { ...cloudValid } : localValid ? { ...localValid } : null
}

export function applyMergedLicenseToSnapshot(
  snapshot: MasterSessionSnapshot,
  mergedLicense: ProLicenseRecord | null,
  isProduction: boolean,
  now = Date.now(),
): MasterSessionSnapshot {
  const next: MasterSessionSnapshot = {
    ...snapshot,
    chapters: { ...snapshot.chapters },
    learnedConcepts: [...snapshot.learnedConcepts],
    ...(snapshot.wallet ? { wallet: { ...snapshot.wallet } } : {}),
  }

  if (mergedLicense && Entitlements.isLicenseLocallyValid(mergedLicense, now)) {
    next.proLicense = { ...mergedLicense }
    next.tier = 'pro'
    return next
  }

  if (isProduction) {
    delete next.proLicense
    next.tier = 'free'
  }
  return next
}

export function summarizeSaveOption(
  bundle: CloudSaveBundle,
  overrideProLicense?: ProLicenseRecord | null,
  now = Date.now(),
): SaveSummary {
  const snap = bundle.masterSnapshot
  const highestChapter = getHighestChapterNumber(snap)
  const chapterMeta = CHAPTERS[highestChapter - 1]
  const highestChapterTitle = chapterMeta
    ? `Chương ${highestChapter}: ${chapterMeta.title}`
    : `Chương ${highestChapter}`

  const completedChapters = Object.values(snap.chapters).filter(
    ch => ch.status === 'completed',
  ).length

  const effectiveLicense = mergeProEntitlement(snap.proLicense, overrideProLicense, now)

  return {
    highestChapter,
    highestChapterTitle,
    completedChapters,
    walletCash: getWalletCashForSync(snap),
    hasPro: Boolean(effectiveLicense),
    proExpiresAt: effectiveLicense?.expiresAt ?? null,
  }
}

export function isValidChapterIdValue(value: unknown): value is ChapterId {
  return typeof value === 'string' && CHAPTERS.some(ch => ch.id === value)
}
