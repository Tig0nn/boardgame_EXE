import React, { useState, useRef, useEffect, useSyncExternalStore } from 'react';
import type { SubscriptionTier } from '../../../src/data/chapters.ts';
import { PRO_SUBSCRIPTION_PLAN } from '../../../src/game/entitlements.ts';
import { webAnalytics } from '../analytics/runtime';
import { sound } from '../utils/audio';
import { GamifiedModal } from './GamifiedModal';
import { MonoIcon } from './MonoIcon';
import { isAutoShowRulesEnabled, setAutoShowRulesEnabled } from '../game/rules-settings';
import { assetUrl } from '../utils/assets';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  tier?: SubscriptionTier;
  onActivatePro?: () => void;
  onDeactivatePro?: () => void;
  onRestart?: () => void;
  onHelp?: () => void;
}

interface MaskedSettingIconProps {
  src: string;
  alt: string;
  size?: number;
  color: string;
  glowColor?: string;
  style?: React.CSSProperties;
}

const MaskedSettingIcon: React.FC<MaskedSettingIconProps> = ({
  src,
  alt,
  size = 24,
  color,
  glowColor,
  style = {},
}) => {
  return (
    <span
      role="img"
      aria-label={alt}
      style={{
        display: 'inline-block',
        width: `${size}px`,
        height: `${size}px`,
        backgroundColor: color,
        WebkitMaskImage: `url(${src})`,
        WebkitMaskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskImage: `url(${src})`,
        maskRepeat: 'no-repeat',
        maskPosition: 'center',
        maskSize: 'contain',
        flexShrink: 0,
        verticalAlign: 'middle',
        filter: glowColor ? `drop-shadow(0 2px 5px ${glowColor})` : undefined,
        transition: 'background-color 0.2s ease, transform 0.2s ease',
        ...style,
      }}
    />
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  isMuted,
  onToggleMute,
  tier = 'free',
  onActivatePro,
  onDeactivatePro,
  onRestart,
}) => {
  const [autoRules, setAutoRules] = useState(() => isAutoShowRulesEnabled());
  const analytics = useSyncExternalStore(webAnalytics.subscribe, webAnalytics.getSnapshot, webAnalytics.getSnapshot);
  const [confirmingRestart, setConfirmingRestart] = useState(false);
  const restartTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Dọn dẹp timer khi modal đóng hoặc unmount
  useEffect(() => {
    return () => {
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
      }
    };
  }, []);

  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (!isOpen) {
      setConfirmingRestart(false);
    }
  }

  useEffect(() => {
    if (!isOpen && restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleToggleSound = () => {
    sound.playClick();
    onToggleMute();
  };

  const handleToggleAutoRules = () => {
    sound.playClick();
    const next = !autoRules;
    setAutoRules(next);
    setAutoShowRulesEnabled(next);
  };

  const handleRestartClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    sound.playClick();

    if (!confirmingRestart) {
      // Bước 1: Kích hoạt trạng thái cảnh báo xác nhận nội bộ 2 bước
      setConfirmingRestart(true);
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
      }
      // Tự động hoàn nguyên sau 4.5 giây nếu người chơi không bấm xác nhận
      restartTimerRef.current = setTimeout(() => {
        setConfirmingRestart(false);
      }, 4500);
    } else {
      // Bước 2: Người chơi đã bấm xác nhận lần thứ 2 -> thực thi reset
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
      }
      setConfirmingRestart(false);
      onRestart?.();
      onClose();
    }
  };

  const handleCancelRestart = (e: React.MouseEvent) => {
    e.stopPropagation();
    sound.playClick();
    setConfirmingRestart(false);
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
    }
  };

  return (
    <GamifiedModal
      badgeText="CÀI ĐẶT TRÒ CHƠI"
      title="Tùy Chọn Trải Nghiệm"
      onClose={onClose}
      primaryAction={{
        label: 'Đóng Cài Đặt',
        onClick: onClose,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          fontFamily: 'var(--font-body)',
        }}
      >
        <button type="button" role="switch" aria-label="Thống kê gameplay ẩn danh"
          aria-checked={analytics.consent === 'enabled'} disabled={!analytics.ready || !analytics.configured || !analytics.storageAvailable}
          onClick={() => { void webAnalytics.setConsent(analytics.consent !== 'enabled').then(() => webAnalytics.flush()) }}
          style={{ minHeight: 60, textAlign: 'left', padding: '12px 14px', borderRadius: 20, border: '1.5px solid #BBF7D0', background: '#F0FDF4', fontFamily: 'inherit', color: '#065F46', cursor: 'pointer' }}>
          <strong>Thống kê gameplay ẩn danh · {analytics.consent === 'enabled' ? 'Bật' : 'Tắt'}</strong>
          <span style={{ display: 'block', fontSize: 12, lineHeight: 1.5 }}>
            {!analytics.configured ? 'Chưa cấu hình thống kê.' : !analytics.storageAvailable ? 'Trình duyệt không lưu được lựa chọn; thống kê đã tắt.' : 'Chỉ ghi nhận mở app và tiến độ chơi. Không gửi email, số tiền hoặc dữ liệu ván lưu. Có thể tắt bất cứ lúc nào.'}
          </span>
        </button>
        {/* 1. THẺ CÀI ĐẶT ÂM THANH (EMERALD MINT THEME) */}
        <div
          onClick={handleToggleSound}
          role="button"
          tabIndex={0}
          aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          style={{
            background: isMuted ? '#F8FAFC' : 'linear-gradient(135deg, #FFFFFF 0%, #F0FDF4 100%)',
            border: isMuted ? '1.5px solid #E2E8F0' : '1.5px solid #BBF7D0',
            borderRadius: '20px',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: isMuted ? '0 2px 6px rgba(0,0,0,0.02)' : '0 4px 12px rgba(16, 185, 129, 0.12)',
            cursor: 'pointer',
            transition: 'all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)',
            userSelect: 'none',
          }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(0.97)';
          }}
          onPointerUp={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <MaskedSettingIcon
                src={assetUrl('assets/sound-new-icon.png')}
                alt="Âm thanh"
                size={28}
                color={isMuted ? '#64748B' : '#059669'}
                glowColor={isMuted ? undefined : 'rgba(16, 185, 129, 0.45)'}
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: '14.5px',
                  fontWeight: 900,
                  color: isMuted ? '#334155' : '#065F46',
                  letterSpacing: '0.2px',
                }}
              >
                Âm Thanh & Hiệu Ứng
              </div>
              <div style={{ fontSize: '11.5px', color: isMuted ? '#64748B' : '#047857', fontWeight: 600 }}>
                {isMuted ? 'Đang tắt tiếng toàn bộ trò chơi' : 'Bật nhạc nền & âm thanh xúc xắc'}
              </div>
            </div>
          </div>

          {/* Gamified Toggle Switch */}
          <div
            style={{
              width: '54px',
              height: '32px',
              borderRadius: '9999px',
              background: isMuted ? '#CBD5E1' : '#10B981',
              padding: '3px',
              display: 'flex',
              alignItems: 'center',
              boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.2)',
              transition: 'background 0.2s ease',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: '#FFFFFF',
                boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                transform: isMuted ? 'translateX(0)' : 'translateX(22px)',
                transition: 'transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            />
          </div>
        </div>

        {/* 2. THẺ BẬT/TẮT TỰ ĐỘNG MỞ LUẬT CHƠI (ROYAL PURPLE THEME) */}
        <div
          onClick={handleToggleAutoRules}
          role="button"
          tabIndex={0}
          aria-label={autoRules ? 'Tắt tự động mở luật chơi' : 'Bật tự động mở luật chơi'}
          style={{
            background: !autoRules ? '#F8FAFC' : 'linear-gradient(135deg, #FFFFFF 0%, #F5F3FF 100%)',
            border: !autoRules ? '1.5px solid #E2E8F0' : '1.5px solid #DDD6FE',
            borderRadius: '20px',
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: !autoRules ? '0 2px 6px rgba(0,0,0,0.02)' : '0 4px 12px rgba(124, 58, 237, 0.12)',
            cursor: 'pointer',
            transition: 'all 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)',
            userSelect: 'none',
          }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(0.97)';
          }}
          onPointerUp={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <MaskedSettingIcon
                src={assetUrl('assets/knowledge-icon.png')}
                alt="Tự động mở luật chơi"
                size={28}
                color={!autoRules ? '#64748B' : '#7C3AED'}
                glowColor={!autoRules ? undefined : 'rgba(124, 58, 237, 0.45)'}
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: '14.5px',
                  fontWeight: 900,
                  color: !autoRules ? '#334155' : '#5B21B6',
                  letterSpacing: '0.2px',
                }}
              >
                Tự Động Mở Luật Chơi
              </div>
              <div style={{ fontSize: '11.5px', color: !autoRules ? '#64748B' : '#6D28D9', fontWeight: 600 }}>
                {autoRules ? 'Tự động mở quy tắc khi chọn Chương' : 'Vào thẳng ván đấu không mở luật'}
              </div>
            </div>
          </div>

          {/* Gamified Toggle Switch */}
          <div
            style={{
              width: '54px',
              height: '32px',
              borderRadius: '9999px',
              background: !autoRules ? '#CBD5E1' : '#8B5CF6',
              padding: '3px',
              display: 'flex',
              alignItems: 'center',
              boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.2)',
              transition: 'background 0.2s ease',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: '#FFFFFF',
                boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                transform: !autoRules ? 'translateX(0)' : 'translateX(22px)',
                transition: 'transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            />
          </div>
        </div>

        {/* 2B. THẺ NÂNG CẤP GÓI PLAYBOARD PRO (29.000đ/THÁNG · DÙNG THỬ MIỄN PHÍ) */}
        {(onActivatePro || onDeactivatePro) && (
          <div
            style={{
              background: tier === 'pro'
                ? 'linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)'
                : 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
              border: tier === 'pro' ? '1.5px solid #F59E0B' : '1.5px solid #FCD34D',
              borderRadius: '20px',
              padding: '12px 14px',
              display: 'grid',
              gap: '9px',
              boxShadow: '0 4px 12px rgba(245, 158, 11, 0.14)',
              color: '#78350F',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <span
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '10px',
                    background: tier === 'pro' ? '#D97706' : '#F59E0B',
                    color: '#FFFFFF',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <MonoIcon name="star" size={18} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#78350F' }}>
                    {PRO_SUBSCRIPTION_PLAN.name} · {PRO_SUBSCRIPTION_PLAN.priceLabel}
                  </div>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#92400E' }}>
                    {tier === 'pro' ? 'Đang kích hoạt · Mở Chương 4–5 theo tiến độ' : `${PRO_SUBSCRIPTION_PLAN.trialLabel} · Mở khóa Chương 4–5`}
                  </div>
                </div>
              </div>
              <span
                style={{
                  padding: '3px 8px',
                  borderRadius: '999px',
                  background: tier === 'pro' ? '#047857' : '#92400E',
                  color: '#FFFFFF',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {tier === 'pro' ? 'PRO ACTIVE' : 'FREE'}
              </span>
            </div>

            <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '4px', fontSize: '11.5px', lineHeight: 1.4, color: '#78350F' }}>
              {PRO_SUBSCRIPTION_PLAN.benefits.map(benefit => (
                <li key={benefit}>{benefit}</li>
              ))}
            </ul>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: '#92400E', fontWeight: 600 }}>
                {PRO_SUBSCRIPTION_PLAN.billingNote}
              </span>
              {tier !== 'pro' && onActivatePro ? (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onActivatePro();
                  }}
                  style={{
                    border: 0,
                    borderRadius: '12px',
                    padding: '8px 14px',
                    background: 'linear-gradient(180deg, #F59E0B 0%, #D97706 100%)',
                    color: '#FFFFFF',
                    fontFamily: 'inherit',
                    fontSize: '12.5px',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <MonoIcon name="star" size={14} />
                  <span>Lên gói Pro (Dùng thử 0đ · 29k/th)</span>
                </button>
              ) : tier === 'pro' && onDeactivatePro ? (
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onDeactivatePro();
                  }}
                  style={{
                    border: '1px solid #D97706',
                    borderRadius: '12px',
                    padding: '6px 12px',
                    background: 'rgba(255, 255, 255, 0.72)',
                    color: '#78350F',
                    fontFamily: 'inherit',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Chuyển về gói Free
                </button>
              ) : null}
            </div>
          </div>
        )}

        {/* 3. THẺ KHỞI ĐỘNG LẠI VÁN CHƠI (RUBY CRIMSON VỚI XÁC NHẬN 2 BƯỚC AN TOÀN) */}
        {onRestart && (
          <div
            onClick={handleRestartClick}
            role="button"
            tabIndex={0}
            aria-label="Khởi động lại ván chơi"
            style={{
              background: confirmingRestart
                ? 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)'
                : 'linear-gradient(135deg, #FFF1F2 0%, #FFE4E6 100%)',
              border: confirmingRestart ? '2px solid #FCA5A5' : '1.5px solid #FECDD3',
              borderRadius: '20px',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxShadow: confirmingRestart
                ? '0 6px 18px rgba(220, 38, 38, 0.4), 0 0 12px rgba(239, 68, 68, 0.5)'
                : '0 4px 12px rgba(225, 29, 72, 0.1)',
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)',
              userSelect: 'none',
              animation: confirmingRestart ? 'animeWarningPulse 1.2s infinite ease-in-out' : 'none',
            }}
            onPointerDown={(e) => {
              (e.currentTarget as HTMLElement).style.transform = 'scale(0.97)';
            }}
            onPointerUp={(e) => {
              (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1 }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <MaskedSettingIcon
                  src={assetUrl('assets/reset-play.png')}
                  alt="Khởi động lại"
                  size={28}
                  color={confirmingRestart ? '#FFFFFF' : '#DC2626'}
                  glowColor={confirmingRestart ? 'rgba(255, 255, 255, 0.6)' : 'rgba(220, 38, 38, 0.4)'}
                />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: '14.5px',
                    fontWeight: 900,
                    color: confirmingRestart ? '#FFFFFF' : '#9F1239',
                    letterSpacing: '0.2px',
                  }}
                >
                  {confirmingRestart ? 'BẤM LẦN NỮA ĐỂ XÁC NHẬN!' : 'Bắt Đầu Lại Từ Đầu'}
                </div>
                <div
                  style={{
                    fontSize: '11.5px',
                    color: confirmingRestart ? '#FEE2E2' : '#BE123C',
                    fontWeight: 600,
                    lineHeight: 1.3,
                  }}
                >
                  {confirmingRestart
                    ? 'Toàn bộ tiến trình ván chơi sẽ được làm mới'
                    : 'Thiết lập lại ván chơi mới từ đầu'}
                </div>
              </div>
            </div>

            {/* Trạng thái xác nhận hoặc nút Hủy */}
            {confirmingRestart ? (
              <button
                type="button"
                onClick={handleCancelRestart}
                title="Hủy bỏ thao tác làm mới"
                style={{
                  background: 'rgba(255, 255, 255, 0.25)',
                  border: '1.5px solid #FFFFFF',
                  color: '#FFFFFF',
                  borderRadius: '12px',
                  padding: '4px 10px',
                  fontSize: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  marginLeft: '8px',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                }}
              >
                HỦY
              </button>
            ) : (
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: '#FECDD3',
                  border: '1px solid #F43F5E',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#9F1239',
                  fontSize: '15px',
                  fontWeight: 900,
                  boxShadow: '0 2px 4px rgba(225, 29, 72, 0.2)',
                  flexShrink: 0,
                }}
              >
                ➔
              </div>
            )}
          </div>
        )}
      </div>
    </GamifiedModal>
  );
};
