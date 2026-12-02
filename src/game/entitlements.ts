import { CHAPTERS } from '../data/chapters.ts'
import type { SubscriptionTier } from '../data/chapters.ts'

export const PRO_FEATURES = ['ai-companion-extended', 'detailed-reports'] as const
export type FeatureId = (typeof PRO_FEATURES)[number]

export const PRO_SUBSCRIPTION_PLAN = {
  id: 'playboard-pro',
  name: 'PlayBoard Pro',
  priceVnd: 29_000,
  priceLabel: '29.000 đ/tháng',
  trialLabel: 'Dùng thử miễn phí',
  billingNote: 'Bật dùng thử 0đ trong Cài đặt · Chưa thu phí tự động',
  benefits: [
    'Mở khóa Chương 4 (Khủng hoảng thị trường) & Chương 5 (Nhân chuỗi & Gọi vốn) sau khi hoàn thành chương liền trước',
    'Báo cáo Stress-Test, Cap Table & dòng tiền chi tiết cuối mỗi quý',
    'Góc nhìn cố vấn chiến lược chuyên sâu theo từng kịch bản vĩ mô',
  ] as const,
} as const

export class Entitlements {
  private readonly tier: SubscriptionTier

  constructor(tier: SubscriptionTier = 'free') {
    this.tier = tier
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

/** Bật hoặc tắt PlayBoard Pro (dùng thử miễn phí 29.000đ/tháng) trong Cài đặt trước khi gắn cổng thanh toán thật. */
export class TrialEntitlementAdapter implements EntitlementAdapter {
  private readonly enabled: boolean

  constructor(enabled = true) {
    this.enabled = enabled
  }

  activatePro(): SubscriptionTier {
    return this.enabled ? 'pro' : 'free'
  }
}
