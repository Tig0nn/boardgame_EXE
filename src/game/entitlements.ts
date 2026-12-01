import { CHAPTERS } from '../data/chapters.ts'
import type { SubscriptionTier } from '../data/chapters.ts'

export const PRO_FEATURES = ['ai-companion-extended', 'detailed-reports'] as const
export type FeatureId = (typeof PRO_FEATURES)[number]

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
