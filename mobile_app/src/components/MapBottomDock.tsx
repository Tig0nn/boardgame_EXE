import React from 'react';
import { sound } from '../utils/audio';
import { assetUrl } from '../utils/assets';
import { MonoIcon } from './MonoIcon';

export type MapTab = 'inventory' | 'rules' | null;

interface MapBottomDockProps {
  onOpenInventory: () => void;
  onOpenRules: () => void;
  onOpenChapters?: () => void;
}

export const MapBottomDock: React.FC<MapBottomDockProps> = ({
  onOpenInventory,
  onOpenRules,
  onOpenChapters,
}) => {
  return (
    <div
      className="map-bottom-dock-container select-none pointer-events-none"
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        width: '100%',
        zIndex: 50,
        fontFamily: "'Fredoka', sans-serif",
      }}
    >
      {/* NÚT TÚI ĐỒ (INVENTORY / PORTFOLIO) NEO GÓC DƯỚI CÙNG BÊN TRÁI - KHÔNG VIỀN THẺ HỘP THÔ CỨNG */}
      <button
        onClick={() => {
          sound.playClick();
          onOpenInventory();
        }}
        aria-label="Mở Túi Đồ Danh Mục"
        title="Túi đồ"
        className="pointer-events-auto"
        style={{
          position: 'absolute',
          bottom: 'max(32px, env(safe-area-inset-bottom, 32px))',
          left: '36px',
          background: 'none',
          border: 'none',
          outline: 'none',
          cursor: 'pointer',
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          filter: 'drop-shadow(0 10px 22px rgba(0, 0, 0, 0.8))',
          transition: 'transform 0.15s ease',
        }}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)';
        }}
        onPointerUp={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
        }}
      >
        <img
          src={assetUrl('assets/cropped/tuido-icon.png')}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = assetUrl('assets/tuido-icon.png');
          }}
          alt="Túi Đồ"
          style={{
            width: '120px',
            height: '120px',
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </button>

      {/* NÚT KIẾN THỨC (KNOWLEDGE / RULEBOOK) NEO GÓC DƯỚI CÙNG BÊN PHẢI - KHÔNG VIỀN THẺ HỘP THÔ CỨNG */}
      <button
        onClick={() => {
          sound.playClick();
          onOpenRules();
        }}
        aria-label="Mở Sổ Tay Kiến Thức & Luật Chơi"
        title="Kiến thức"
        className="pointer-events-auto"
        style={{
          position: 'absolute',
          bottom: 'max(32px, env(safe-area-inset-bottom, 32px))',
          right: '36px',
          background: 'none',
          border: 'none',
          outline: 'none',
          cursor: 'pointer',
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          filter: 'drop-shadow(0 10px 22px rgba(0, 0, 0, 0.8))',
          transition: 'transform 0.15s ease',
        }}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)';
        }}
        onPointerUp={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
        }}
      >
        <img
          src={assetUrl('assets/cropped/sotay-full-icon.png')}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = assetUrl('assets/sotay.PNG');
          }}
          alt="Kiến Thức"
          style={{
            width: '120px',
            height: '120px',
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </button>

      {onOpenChapters && (
        <button
          type="button"
          onClick={() => { sound.playClick(); onOpenChapters(); }}
          aria-label="Mở thư viện chương"
          title="Các chương"
          className="pointer-events-auto"
          style={{
            position: 'absolute',
            bottom: 'max(38px, env(safe-area-inset-bottom, 38px))',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '72px',
            height: '72px',
            display: 'grid',
            placeItems: 'center',
            border: '1px solid rgba(255,255,255,.7)',
            borderRadius: '50%',
            color: '#fff8e7',
            background: 'rgba(20,35,25,.78)',
            boxShadow: '0 8px 22px rgba(0,0,0,.55)',
            cursor: 'pointer',
          }}
        >
          <MonoIcon name="chapter" size={31} />
        </button>
      )}
    </div>
  );
};
