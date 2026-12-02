import React, { useState } from 'react'
import { useOptionalAuth } from '../auth/authContext'
import { MonoIcon } from './MonoIcon'

export const GoogleLogoIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.23 1.16-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.03 21.17 7.19 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.02 14.01a7.18 7.18 0 0 1 0-4.02V6.85H1.01a11.98 11.98 0 0 0 0 10.3l4.01-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.85c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.03 2.83 1.01 6.85l4.01 3.14C6 7.04 8.75 4.85 12 4.85Z"
    />
  </svg>
)

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Vừa đồng bộ'
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(iso))
  } catch {
    return 'Vừa đồng bộ'
  }
}

export const AccountSyncCard: React.FC = () => {
  const auth = useOptionalAuth()
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  if (!auth) return null

  const {
    configured,
    loading,
    user,
    syncStatus,
    syncError,
    lastSyncedAt,
    signInWithGoogle,
    signOut,
    syncNow,
  } = auth

  const handleSignIn = async () => {
    setBusy(true)
    setLocalError(null)
    try {
      await signInWithGoogle()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể mở đăng nhập Google.')
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    setBusy(true)
    setLocalError(null)
    try {
      await signOut()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể đăng xuất.')
    } finally {
      setBusy(false)
    }
  }

  const handleSyncNow = async () => {
    setBusy(true)
    setLocalError(null)
    try {
      await syncNow()
    } finally {
      setBusy(false)
    }
  }

  const errorText = localError ?? syncError

  return (
    <div
      style={{
        background: user
          ? 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%)'
          : 'linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)',
        border: user ? '1.5px solid #60A5FA' : '1.5px solid #CBD5E1',
        borderRadius: '20px',
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        boxShadow: '0 4px 12px rgba(30, 64, 175, 0.08)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                border: '1.5px solid #3B82F6',
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: '#FFFFFF',
                border: '1.5px solid #CBD5E1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <GoogleLogoIcon size={18} />
            </div>
          )}

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '14px', fontWeight: 900, color: '#1E293B', overflow: 'hidden', textOverflow: user ? 'ellipsis' : 'clip', whiteSpace: user ? 'nowrap' : 'normal' }}>
              {user ? user.displayName : 'Tài khoản Khách'}
            </div>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: user ? '#1D4ED8' : '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user
                ? user.email ?? 'Đã kết nối Google'
                : 'Đăng nhập Google để đồng bộ Chương 1–5 & gói Pro đa thiết bị'}
            </div>
          </div>
        </div>

        <span
          style={{
            padding: '4px 9px',
            borderRadius: '999px',
            fontSize: '10.5px',
            fontWeight: 800,
            background: user
              ? syncStatus === 'error'
                ? '#DC2626'
                : syncStatus === 'syncing'
                  ? '#2563EB'
                  : '#047857'
              : '#64748B',
            color: '#FFFFFF',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          {user
            ? syncStatus === 'syncing'
              ? 'ĐANG ĐỒNG BỘ'
              : syncStatus === 'error'
                ? 'LỖI SYNC'
                : 'CLOUD SYNC'
            : 'KHÁCH'}
        </span>
      </div>

      {errorText && (
        <div
          style={{
            fontSize: '11.5px',
            fontWeight: 700,
            color: '#B91C1C',
            background: '#FEE2E2',
            border: '1px solid #FECACA',
            borderRadius: '10px',
            padding: '6px 9px',
          }}
        >
          {errorText}
        </div>
      )}

      {!configured ? (
        <div style={{ fontSize: '11.5px', color: '#475569', fontWeight: 600, lineHeight: 1.4 }}>
          Đồng bộ Google Cloud chưa được kích hoạt trên bản chạy này (thiếu biến Supabase). Bạn vẫn chơi Khách và khôi phục Pro bằng Mã đơn bình thường.
        </div>
      ) : loading ? (
        <div style={{ fontSize: '12px', color: '#475569', fontWeight: 700 }}>
          Đang kiểm tra phiên Google...
        </div>
      ) : user ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '11px', color: '#1E3A8A', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <MonoIcon name="check" size={13} />
            <span>Cập nhật: {formatSyncTime(lastSyncedAt)}</span>
          </span>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              disabled={busy || syncStatus === 'syncing'}
              onClick={handleSyncNow}
              style={{
                padding: '6px 10px',
                borderRadius: '10px',
                border: '1px solid #3B82F6',
                background: '#FFFFFF',
                color: '#1D4ED8',
                fontSize: '11.5px',
                fontWeight: 800,
                cursor: busy ? 'wait' : 'pointer',
              }}
            >
              Đồng bộ ngay
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSignOut}
              style={{
                padding: '6px 10px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#F8FAFC',
                color: '#475569',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: busy ? 'wait' : 'pointer',
              }}
            >
              Đăng xuất
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={handleSignIn}
          className="account-google-login-button"
          style={{
            width: '100%',
            minHeight: '48px',
            boxSizing: 'border-box',
            padding: '10px 14px',
            borderRadius: '12px',
            border: '1px solid #D1D5DB',
            background: '#FFFFFF',
            color: '#1E293B',
            fontSize: '14px',
            fontWeight: 700,
            cursor: busy ? 'wait' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            textAlign: 'left',
            gap: '12px',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
          }}
        >
          <GoogleLogoIcon size={18} />
          <span style={{ minWidth: 0, lineHeight: 1.25, overflowWrap: 'anywhere' }}>
            {busy ? 'Đang chuyển sang Google...' : 'Đăng nhập với Google'}
          </span>
        </button>
      )}
    </div>
  )
}
