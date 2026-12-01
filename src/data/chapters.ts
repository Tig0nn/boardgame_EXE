export type SubscriptionTier = 'free' | 'pro'
export type ChapterId = 'chapter-1' | 'chapter-2' | 'chapter-3' | 'chapter-4' | 'chapter-5'
export type ChapterReleaseStatus = 'available' | 'coming-soon'

export interface ChapterDefinition {
  id: ChapterId
  number: number
  title: string
  subtitle: string
  learningGoal: string
  status: ChapterReleaseStatus
  requiredTier: SubscriptionTier
  prerequisiteId?: ChapterId
  engine: ChapterId
}

export const CHAPTERS: readonly ChapterDefinition[] = [
  {
    id: 'chapter-1', number: 1, title: 'Cờ Tỷ Phú B18',
    subtitle: 'Quản lý vốn cá nhân qua bốn vòng',
    learningGoal: 'Cân bằng tăng trưởng tài sản, thanh khoản và quỹ dự phòng.',
    status: 'available', requiredTier: 'free', engine: 'chapter-1',
  },
  {
    id: 'chapter-2', number: 2, title: 'Khởi Nghiệp Quán Cà Phê',
    subtitle: 'Mở quán F&B, quản lý thu–chi & vượt điểm hòa vốn',
    learningGoal: 'Vận hành quán cà phê qua 6 tháng (6 vòng bàn cờ), cân đối doanh thu, định phí, tồn kho và đạt lãi ròng dương.',
    status: 'available', requiredTier: 'free', prerequisiteId: 'chapter-1', engine: 'chapter-2',
  },
  {
    id: 'chapter-3', number: 3, title: 'Sàn Chứng Khoán',
    subtitle: 'Cổ phiếu, cổ tức, lệnh cắt lỗ & vượt bão Black Monday',
    learningGoal: 'Đa dạng hóa ≥ 3 mã, tránh bẫy bơm xả, dùng lệnh cắt lỗ và bảo toàn tài sản qua 6 kỳ giao dịch.',
    status: 'available', requiredTier: 'free', prerequisiteId: 'chapter-2', engine: 'chapter-3',
  },
  {
    id: 'chapter-4', number: 4, title: 'Khủng hoảng thị trường',
    subtitle: 'Phòng thủ danh mục và thanh khoản',
    learningGoal: 'Ứng phó cú sốc lãi suất, nhu cầu và chi phí mà không mất khả năng thanh toán.',
    status: 'coming-soon', requiredTier: 'pro', prerequisiteId: 'chapter-3', engine: 'chapter-4',
  },
  {
    id: 'chapter-5', number: 5, title: 'Tăng trưởng & gọi vốn',
    subtitle: 'Mở rộng doanh nghiệp có kỷ luật',
    learningGoal: 'Cân nhắc vốn vay, vốn cổ phần, pha loãng và giá trị dài hạn.',
    status: 'coming-soon', requiredTier: 'pro', prerequisiteId: 'chapter-4', engine: 'chapter-5',
  },
] as const

export const CHAPTER_BY_ID = Object.fromEntries(CHAPTERS.map(chapter => [chapter.id, chapter])) as Record<ChapterId, ChapterDefinition>
