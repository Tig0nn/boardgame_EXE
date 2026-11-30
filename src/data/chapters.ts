export type SubscriptionTier = 'free' | 'pro'

export interface ChapterDefinition {
  id: string
  number: number
  title: string
  subtitle: string
  status: 'available' | 'coming-soon'
  requiredTier: SubscriptionTier
}

export const CHAPTERS: readonly ChapterDefinition[] = [
  {
    id: 'chapter-1',
    number: 1,
    title: 'Cờ Tỷ Phú B18',
    subtitle: 'Tích lũy tài sản qua bốn vòng chơi',
    status: 'available',
    requiredTier: 'free',
  },
  {
    id: 'chapter-2',
    number: 2,
    title: 'Chương 2',
    subtitle: 'Nội dung đang được thiết kế lại',
    status: 'coming-soon',
    requiredTier: 'pro',
  },
  {
    id: 'chapter-3',
    number: 3,
    title: 'Chương 3',
    subtitle: 'Nội dung đang được thiết kế lại',
    status: 'coming-soon',
    requiredTier: 'pro',
  },
  {
    id: 'chapter-4',
    number: 4,
    title: 'Chương 4',
    subtitle: 'Nội dung đang được thiết kế lại',
    status: 'coming-soon',
    requiredTier: 'pro',
  },
] as const

export type ChapterId = (typeof CHAPTERS)[number]['id']
