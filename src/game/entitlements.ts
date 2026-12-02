import { CHAPTERS } from '../data/chapters.ts'
import type { SubscriptionTier } from '../data/chapters.ts'

export const PRO_FEATURES = ['ai-companion-extended', 'detailed-reports'] as const
export type FeatureId = (typeof PRO_FEATURES)[number]

export interface ProLicenseRecord {
  token: string
  orderCode: string
  expiresAt: number
}

export const PRO_SUBSCRIPTION_PLAN = {
  id: 'playboard-pro',
  name: 'PlayBoard Pro',
  priceVnd: 29_000,
  durationDays: 30,
  priceLabel: '29.000 đ / 30 ngày',
  trialLabel: 'Thanh toán VietQR',
  billingNote: 'Chuyển khoản VietQR · Tự động mở khóa 30 ngày không cần đăng nhập',
  benefits: [
    'Mở khóa Chương 4 (Khủng hoảng thị trường) & Chương 5 (Nhân chuỗi & Gọi vốn) sau khi hoàn thành chương liền trước',
    'Báo cáo Stress-Test, Cap Table & dòng tiền chi tiết cuối mỗi quý',
    'Góc nhìn cố vấn chiến lược chuyên sâu theo từng kịch bản vĩ mô · Khôi phục bằng Mã đơn',
  ] as const,
} as const

export function isProLicenseLocallyValid(
  license: ProLicenseRecord | null | undefined,
  now = Date.now(),
): license is ProLicenseRecord {
  return Entitlements.isLicenseLocallyValid(license, now)
}

export class Entitlements {
  private readonly tier: SubscriptionTier

  constructor(tier: SubscriptionTier = 'free') {
    this.tier = tier
  }

  static isValidLicenseFormat(license: unknown): license is ProLicenseRecord {
    if (!license || typeof license !== 'object') return false
    const candidate = license as Partial<ProLicenseRecord>
    return (
      typeof candidate.token === 'string' &&
      candidate.token.includes('.') &&
      typeof candidate.orderCode === 'string' &&
      /^PBPRO[A-Z0-9]{6}$/.test(candidate.orderCode) &&
      typeof candidate.expiresAt === 'number' &&
      Number.isFinite(candidate.expiresAt)
    )
  }

  static isLicenseLocallyValid(
    license: unknown,
    now = Date.now(),
  ): license is ProLicenseRecord {
    return Entitlements.isValidLicenseFormat(license) && license.expiresAt > now
  }

  getTier(): SubscriptionTier {
    return this.tier
  }

  canAccessChapter(chapterId: string): boolean {
    const chapter = CHAPTERS.find(candidate => candidate.id === chapterId)
    return chapter !== undefined && (chapter.requiredTier === 'free' || this.tier === 'pro')
  }

  canUseFeature(featureId: string): boolean {
    return PRO_FEATURES.includes(featureId as FeatureId) && this.tier === 'pro'
  }
}

export interface EntitlementAdapter {
  activatePro(): SubscriptionTier
}

/** Local demo only. UI must enable this adapter only in dev/test. */
export class MockEntitlementAdapter implements EntitlementAdapter {
  private readonly enabled: boolean

  constructor(enabled = false) {
    this.enabled = enabled
  }

  activatePro(): SubscriptionTier {
    return this.enabled ? 'pro' : 'free'
  }
}

/** Kích hoạt gói Pro từ license đã được máy chủ cấp sau thanh toán VietQR. */
export class ServerVerifiedEntitlementAdapter implements EntitlementAdapter {
  private readonly license: ProLicenseRecord | null
  private readonly now: number

  constructor(license: ProLicenseRecord | null, now = Date.now()) {
    this.license = license
    this.now = now
  }

  activatePro(): SubscriptionTier {
    return Entitlements.isLicenseLocallyValid(this.license, this.now) ? 'pro' : 'free'
  }
}

/** Bật hoặc tắt PlayBoard Pro cục bộ (chỉ dùng trong DEV/test). */
export class TrialEntitlementAdapter implements EntitlementAdapter {
  private readonly enabled: boolean

  constructor(enabled = true) {
    this.enabled = enabled
  }

  activatePro(): SubscriptionTier {
    return this.enabled ? 'pro' : 'free'
  }
}
