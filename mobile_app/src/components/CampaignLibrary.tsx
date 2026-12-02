import { useState } from 'react'
import type { ChapterView, ChapterLockReason } from '../../../src/game/master-session.ts'
import type { SubscriptionTier } from '../../../src/data/chapters.ts'
import { MonoIcon } from './MonoIcon'
import './campaign-library.css'

const icons = ['personal-finance', 'startup', 'operations', 'market-shock', 'growth'] as const

interface CampaignLibraryProps {
  chapters: ChapterView[]
  tier: SubscriptionTier
  developerTools?: boolean
  onBack: () => void
  onSelect: (chapterId: string) => void
  onActivatePro?: () => void
}

export function CampaignLibrary({ chapters, tier, developerTools = false, onBack, onSelect, onActivatePro }: CampaignLibraryProps) {
  const [paywallOpen, setPaywallOpen] = useState(false)
  const [toast, setToast] = useState('')

  const lockMessage: Record<Exclude<ChapterLockReason, null>, string> = {
    pro: 'Cần PlayBoard Pro để mở chương này.',
    progression: 'Hoàn thành chương trước để mở chương tiếp theo.',
    'coming-soon': 'Chương này đang được hoàn thiện.',
  }

  const select = (chapter: ChapterView) => {
    if (chapter.locked) {
      if (chapter.lockReason === 'pro') setPaywallOpen(true)
      else {
        setToast(lockMessage[chapter.lockReason ?? 'progression'])
        window.setTimeout(() => setToast(''), 2400)
      }
      return
    }
    onSelect(chapter.id)
  }

  return <main className="campaign-library" aria-labelledby="campaign-title">
    <header className="campaign-library__header">
      <button className="campaign-icon-button" type="button" aria-label="Quay lại bản đồ" onClick={onBack}><MonoIcon name="back" /></button>
      <div><p className="campaign-eyebrow">HÀNH TRÌNH TÀI CHÍNH</p><h1 id="campaign-title">Chọn chương</h1></div>
      <span className={`campaign-tier campaign-tier--${tier}`}>{tier === 'pro' ? 'PRO' : 'FREE'}</span>
    </header>

    <p className="campaign-library__intro">Năm chặng đường, từ quản lý vốn cá nhân đến mở rộng doanh nghiệp.</p>

    <ol className="campaign-chapter-list">
      {chapters.map((chapter, index) => <li key={chapter.id}>
        <button className={`campaign-chapter ${chapter.locked ? 'is-locked' : ''} ${chapter.progress === 'completed' ? 'is-complete' : ''}`} type="button" onClick={() => select(chapter)} aria-label={`${chapter.title}${chapter.locked ? `, ${lockMessage[chapter.lockReason ?? 'progression']}` : ''}`}>
          <span className="campaign-chapter__number">{String(chapter.number).padStart(2, '0')}</span>
          <span className="campaign-chapter__icon"><MonoIcon name={icons[index]} size={25} /></span>
          <span className="campaign-chapter__copy"><strong>{chapter.title}</strong><small>{chapter.subtitle}</small><span className="campaign-progress"><span style={{ width: `${Math.round(chapter.progressValue * 100)}%` }} /></span></span>
          <span className={`campaign-chapter__badge ${chapter.requiredTier === 'pro' ? 'is-pro' : ''}`}>
            {chapter.status === 'coming-soon' ? 'SẮP RA MẮT' : chapter.locked && chapter.lockReason === 'pro' ? <><MonoIcon name="lock" size={14} /> PRO</> : chapter.progress === 'completed' ? <><MonoIcon name="check" size={14} /> XONG</> : chapter.locked ? 'KHÓA' : chapter.requiredTier === 'pro' ? 'PRO' : chapter.progress === 'in-progress' ? 'TIẾP TỤC' : 'FREE'}
          </span>
          <span className="campaign-chapter__arrow" aria-hidden="true">›</span>
        </button>
      </li>)}
    </ol>

    <footer className="campaign-library__footer"><span>Chương 1–3 miễn phí · Chương 4–5 thuộc Pro</span><button type="button" onClick={() => setPaywallOpen(true)}>Xem quyền lợi Pro</button></footer>

    {developerTools && <aside className="campaign-dev-tools" aria-label="Công cụ kiểm thử">
      <span>DEV/TEST</span>
      {tier !== 'pro' && <button type="button" onClick={onActivatePro}>Bật Pro mock</button>}
    </aside>}

    {toast && <div className="campaign-toast" role="status">{toast}</div>}
    {paywallOpen && <div className="campaign-paywall-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setPaywallOpen(false) }}>
      <section className="campaign-paywall" role="dialog" aria-modal="true" aria-labelledby="campaign-paywall-title">
        <button className="campaign-icon-button campaign-paywall__close" type="button" aria-label="Đóng" onClick={() => setPaywallOpen(false)}>×</button>
        <MonoIcon name="sparkle" size={38} className="campaign-paywall__symbol" />
        <p className="campaign-eyebrow">PLAYBOARD PRO · 29.000 đ / 30 ngày</p>
        <h2 id="campaign-paywall-title">Mở rộng hành trình Chương 4–5</h2>
        <ul><li>Chương 4: Khủng hoảng thị trường &amp; thanh khoản (sau khi xong Ch.3)</li><li>Chương 5: Nhân chuỗi F&amp;B, Nhượng quyền &amp; Gọi vốn 5 Tỷ</li><li>Báo cáo Stress-Test, Cap Table &amp; khôi phục theo tài khoản Billing</li></ul>
        <p className="campaign-paywall__note">{developerTools ? 'Chế độ thử nghiệm DEV hoặc thanh toán VietQR.' : 'Quét mã VietQR trong Cài đặt · tự động kích hoạt sau vài giây, không cần đăng nhập.'}</p>
        {tier !== 'pro' && onActivatePro && <button className="campaign-primary-button" type="button" onClick={() => { onActivatePro(); setPaywallOpen(false) }}>{developerTools ? 'Mở cài đặt Pro / DEV' : 'Mua Premium qua payOS (29.000 đ / 30 ngày)'}</button>}
        <button className="campaign-secondary-button" type="button" onClick={() => setPaywallOpen(false)}>Để sau</button>
      </section>
    </div>}
  </main>
}
