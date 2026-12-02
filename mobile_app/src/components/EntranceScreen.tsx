import React, { useState } from 'react';
import { sound } from '../utils/audio';
import { SettingsModal } from './SettingsModal';
import { assetUrl } from '../utils/assets';
import { useOptionalAuth } from '../auth/authContext';
import { GoogleLogoIcon } from './AccountSyncCard';

interface EntranceScreenProps {
  onPlay: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  onRestart?: () => void;
  onHelp?: () => void;
  onOpenSettings?: () => void;
}

export const EntranceScreen: React.FC<EntranceScreenProps> = ({
  onPlay,
  isMuted = false,
  onToggleMute,
  onRestart,
  onHelp,
  onOpenSettings,
}) => {
  const [localSettingsOpen, setLocalSettingsOpen] = useState(false);
  const auth = useOptionalAuth();
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    if (!auth) return;
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      sound.playClick();
    } catch {
      // Ignore audio errors
    }
    try {
      await auth.signInWithGoogle();
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Không thể mở đăng nhập Google.');
      setGoogleBusy(false);
    }
  };

  const handlePlayClick = () => {
    try {
      sound.unlockAudio();
      sound.playClick();
      if (!sound.isMuted) sound.startBgm();
    } catch {
      // Audio failure should never block game launch
    }
    onPlay();
  };

  const handleToggleSound = () => {
    try {
      sound.playClick();
      onToggleMute?.();
    } catch {
      // Ignore
    }
  };

  const handleOpenSettings = () => {
    try {
      sound.playClick();
    } catch {
      // Ignore
    }
    if (onOpenSettings) {
      onOpenSettings();
    } else {
      setLocalSettingsOpen(true);
    }
  };

  return (
    <div
      className="entrance-screen-root relative overflow-hidden flex flex-col items-center justify-between"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 'max(36px, env(safe-area-inset-top)) 32px max(120px, env(safe-area-inset-bottom)) 32px',
        boxSizing: 'border-box',
        zIndex: 10,
        fontFamily: 'var(--font-body)',
        userSelect: 'none',
        writingMode: 'horizontal-tb',
        pointerEvents: 'auto',
      }}
    >
      {/* 1. Nền Màn Hình Chờ Xoay Vòng Tiến Lui (WebP Q88 tối ưu hóa kèm fallback) */}
      <img
        src={assetUrl('assets/splash-game.webp')}
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).src = assetUrl('assets/splash-game.png');
        }}
        alt="Màn hình chờ Xoay Vòng Tiến Lui"
        className="pointer-events-none select-none"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          pointerEvents: 'none',
          zIndex: 0,
          userSelect: 'none',
        }}
      />

      {/* 2. Top Action Bar: Sound Button & Setting Button */}
      <div
        className="pointer-events-auto relative z-50 flex items-center justify-between w-full"
        style={{
          position: 'relative',
          zIndex: 50,
          pointerEvents: 'auto',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        {/* Nút Âm Thanh Góc Trái */}
        <button
          type="button"
          onClick={handleToggleSound}
          className="medieval-icon-btn pointer-events-auto relative z-50 cursor-pointer"
          aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          title={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          style={{
            width: '84px',
            height: '88px',
            position: 'relative',
            zIndex: 50,
            pointerEvents: 'auto',
            cursor: 'pointer',
            background: 'none',
            border: 'none',
            outline: 'none',
            padding: 0,
            transition: 'transform 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(0.88)';
          }}
          onPointerUp={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
          }}
        >
          <img
            src={assetUrl('assets/cropped/sound-btn.png')}
            alt="Âm thanh"
            className="pointer-events-none select-none w-full h-full object-contain"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              filter: isMuted ? 'grayscale(0.8) opacity(0.6)' : 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.4))',
              pointerEvents: 'none',
            }}
          />
          {isMuted && (
            <span
              className="pointer-events-none select-none"
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                fontSize: '34px',
                color: '#dc2626',
                fontWeight: 900,
                textShadow: '0 0 8px #ffffff, 0 2px 4px rgba(0, 0, 0, 0.8)',
                pointerEvents: 'none',
                fontFamily: 'var(--font-body)',
              }}
            >
              ✕
            </span>
          )}
        </button>

        {/* Nút Cài Đặt Góc Phải */}
        <button
          type="button"
          onClick={handleOpenSettings}
          className="medieval-icon-btn pointer-events-auto relative z-50 cursor-pointer"
          aria-label="Mở Cài Đặt"
          title="Mở Cài Đặt"
          style={{
            width: '76px',
            height: '88px',
            position: 'relative',
            zIndex: 50,
            pointerEvents: 'auto',
            cursor: 'pointer',
            background: 'none',
            border: 'none',
            outline: 'none',
            padding: 0,
            transition: 'transform 0.15s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(0.88)';
          }}
          onPointerUp={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
          }}
        >
          <img
            src={assetUrl('assets/cropped/setting-btn.png')}
            alt="Cài Đặt"
            className="pointer-events-none select-none w-full h-full object-contain"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              filter: 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.4))',
              pointerEvents: 'none',
            }}
          />
        </button>
      </div>

      {/* 3. Nút "CHƠI" Play Icon Nổi Bật Ở Khu Vực Hành Động Phía Dưới (Kèm Hiệu Ứng Thở Breathing Glow) */}
      <div
        className="pointer-events-auto relative z-50 flex flex-col items-center w-full"
        style={{
          position: 'relative',
          zIndex: 50,
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: '100%',
          gap: '8px',
        }}
      >
        <button
          type="button"
          onClick={handlePlayClick}
          aria-label="Bắt đầu phiêu lưu"
          className="medieval-play-btn pointer-events-auto relative z-50 cursor-pointer"
          style={{
            background: 'transparent',
            border: 'none',
            outline: 'none',
            padding: 0,
            cursor: 'pointer',
            position: 'relative',
            zIndex: 50,
            pointerEvents: 'auto',
            animation: 'entranceBreathingGlow 2.8s ease-in-out infinite',
            transition: 'transform 0.15s ease',
          }}
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(0.93)';
          }}
          onPointerUp={(e) => {
            (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
          }}
        >
          <img
            src={assetUrl('assets/cropped/play-icon.png')}
            alt="Bắt đầu chơi"
            className="pointer-events-none select-none"
            style={{
              width: 'clamp(280px, 52vw, 480px)',
              height: 'auto',
              maxHeight: '165px',
              objectFit: 'contain',
              pointerEvents: 'none',
            }}
          />
        </button>

        {auth && auth.configured && (
          auth.user ? (
            <button
              type="button"
              onClick={handleOpenSettings}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 14px 6px 8px',
                borderRadius: '999px',
                border: '1.5px solid rgba(255, 255, 255, 0.72)',
                background: 'rgba(15, 23, 42, 0.76)',
                backdropFilter: 'blur(8px)',
                color: '#F8FAFC',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
                maxWidth: '290px',
              }}
            >
              {auth.user.avatarUrl ? (
                <img
                  src={auth.user.avatarUrl}
                  alt={auth.user.displayName}
                  referrerPolicy="no-referrer"
                  style={{ width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <GoogleLogoIcon size={16} />
              )}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {auth.user.displayName}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  fontWeight: 800,
                  padding: '2px 7px',
                  borderRadius: '999px',
                  background: auth.syncStatus === 'error' ? '#DC2626' : '#059669',
                  color: '#FFFFFF',
                  flexShrink: 0,
                }}
              >
                {auth.syncStatus === 'syncing' ? 'Đang lưu' : 'Cloud'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={googleBusy || auth.loading}
              onClick={() => void handleGoogleSignIn()}
              aria-label="Đăng nhập với Google"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                padding: '9px 18px',
                borderRadius: '999px',
                border: '1.5px solid rgba(255, 255, 255, 0.9)',
                background: 'rgba(255, 255, 255, 0.94)',
                color: '#1E293B',
                fontSize: '12.5px',
                fontWeight: 800,
                cursor: googleBusy ? 'wait' : 'pointer',
                boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
              }}
            >
              <GoogleLogoIcon size={17} />
              <span>{googleBusy ? 'Đang chuyển sang Google...' : 'Đăng nhập với Google'}</span>
            </button>
          )
        )}

        {googleError && (
          <div
            style={{
              background: 'rgba(185, 28, 28, 0.9)',
              color: '#FFFFFF',
              padding: '5px 12px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: 700,
            }}
          >
            {googleError}
          </div>
        )}
      </div>

      {/* Animation Styles */}
      <style>{`
        @keyframes entranceBreathingGlow {
          0%, 100% {
            transform: scale(1.0);
            filter: drop-shadow(0 14px 28px rgba(0, 0, 0, 0.65)) drop-shadow(0 0 16px rgba(245, 158, 11, 0.45));
          }
          50% {
            transform: scale(1.035);
            filter: drop-shadow(0 18px 36px rgba(0, 0, 0, 0.8)) drop-shadow(0 0 28px rgba(245, 158, 11, 0.8));
          }
        }
      `}</style>

      {/* Fallback Cửa sổ Cài Đặt Trung Cổ nếu không có onOpenSettings từ App */}
      {!onOpenSettings && (
        <SettingsModal
          isOpen={localSettingsOpen}
          onClose={() => setLocalSettingsOpen(false)}
          isMuted={isMuted}
          onToggleMute={onToggleMute || (() => {})}
          onRestart={onRestart}
          onHelp={onHelp}
        />
      )}
    </div>
  );
};
