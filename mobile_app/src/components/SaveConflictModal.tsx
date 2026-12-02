import React, { useState } from 'react'
import { summarizeSaveOption } from '../../../src/game/cloud-sync.ts'
import type { PendingSaveConflict } from '../auth/authContext'
import { GamifiedModal } from './GamifiedModal'
import { MonoIcon } from './MonoIcon'

interface SaveConflictModalProps {
  conflict: PendingSaveConflict
  onChoose: (choice: 'cloud' | 'local') => Promise<void>
}

export const SaveConflictModal: React.FC<SaveConflictModalProps> = ({ conflict, onChoose }) => {
  const [resolving, setResolving] = useState<'cloud' | 'local' | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const cloudSummary = summarizeSaveOption(conflict.cloud, conflict.mergedLicense)
  const localSummary = summarizeSaveOption(conflict.local, conflict.mergedLicense)

  const handleSelect = async (choice: 'cloud' | 'local') => {
    setResolving(choice)
    setErrorMsg(null)
    try {
      await onChoose(choice)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu lựa chọn. Vui lòng thử lại.')
      setResolving(null)
    }
  }

  return (
    <GamifiedModal
      title="Chọn Bản Lưu Tiến Độ"
      badgeText="ĐỒNG BỘ GOOGLE CLOUD"
      lap={1}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', textAlign: 'left' }}>
        <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.45, color: '#4B5563', fontWeight: 600 }}>
          Cả tài khoản Google trên Cloud và thiết bị này đều đang có tiến độ chơi. Hãy chọn bản lưu bạn muốn giữ lại:
        </p>

        <div
          style={{
            border: '1.5px solid #60A5FA',
            background: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%)',
            borderRadius: '16px',
            padding: '11px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <strong style={{ fontSize: '13.5px', color: '#1E3A8A' }}>Bản trên Google Cloud</strong>
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#1D4ED8', background: '#FFFFFF', padding: '2px 8px', borderRadius: '999px' }}>
              {cloudSummary.highestChapterTitle}
            </span>
          </div>
          <div style={{ fontSize: '12px', color: '#1E40AF', fontWeight: 600, display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <MonoIcon name="chapter" size={13} />
              <span>{cloudSummary.completedChapters} chương xong</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <MonoIcon name="cash" size={13} />
              <span>{cloudSummary.walletCash.toLocaleString('vi-VN')} đ</span>
            </span>
          </div>
          <button
            type="button"
            disabled={resolving !== null}
            onClick={() => void handleSelect('cloud')}
            style={{
              marginTop: '4px',
              width: '100%',
              padding: '9px 12px',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
              color: '#FFFFFF',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: resolving !== null ? 'wait' : 'pointer',
            }}
          >
            {resolving === 'cloud' ? 'Đang tải bản Cloud...' : 'Giữ bản trên Google Cloud'}
          </button>
        </div>

        <div
          style={{
            border: '1.5px solid #FCD34D',
            background: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
            borderRadius: '16px',
            padding: '11px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <strong style={{ fontSize: '13.5px', color: '#78350F' }}>Bản đang chơi trên máy này</strong>
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#B45309', background: '#FFFFFF', padding: '2px 8px', borderRadius: '999px' }}>
              {localSummary.highestChapterTitle}
            </span>
          </div>
          <div style={{ fontSize: '12px', color: '#92400E', fontWeight: 600, display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <MonoIcon name="chapter" size={13} />
              <span>{localSummary.completedChapters} chương xong</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <MonoIcon name="cash" size={13} />
              <span>{localSummary.walletCash.toLocaleString('vi-VN')} đ</span>
            </span>
          </div>
          <button
            type="button"
            disabled={resolving !== null}
            onClick={() => void handleSelect('local')}
            style={{
              marginTop: '4px',
              width: '100%',
              padding: '9px 12px',
              borderRadius: '12px',
              border: 'none',
              background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
              color: '#FFFFFF',
              fontSize: '12.5px',
              fontWeight: 800,
              cursor: resolving !== null ? 'wait' : 'pointer',
            }}
          >
            {resolving === 'local' ? 'Đang đẩy bản máy lên Cloud...' : 'Giữ bản trên máy này & đẩy lên Cloud'}
          </button>
        </div>

        <div style={{ fontSize: '11px', color: '#6B7280', fontWeight: 600, lineHeight: 1.4, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <MonoIcon name="sparkle" size={13} />
          <span>Quyền PlayBoard Pro còn hạn dài nhất sẽ luôn được tự động giữ lại.</span>
        </div>

        {errorMsg && (
          <div style={{ fontSize: '12px', color: '#B91C1C', fontWeight: 700 }}>{errorMsg}</div>
        )}
      </div>
    </GamifiedModal>
  )
}
