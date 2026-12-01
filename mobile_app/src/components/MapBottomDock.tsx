import React from 'react';
import { sound } from '../utils/audio';
import { MonoIcon } from './MonoIcon';

interface MapBottomDockProps {
  onOpenOverview: () => void;
}

export const MapBottomDock: React.FC<MapBottomDockProps> = ({ onOpenOverview }) => {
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
        display: 'flex',
        justifyContent: 'center',
        paddingBottom: 'max(28px, env(safe-area-inset-bottom, 28px))',
        fontFamily: "'Fredoka', sans-serif",
      }}
    >
      <button
        type="button"
        onClick={() => {
          sound.playClick();
          onOpenOverview();
        }}
        aria-label="Mở Tổng Quan Trò Chơi"
        title="Tổng quan"
        className="pointer-events-auto"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          minHeight: '54px',
          padding: '12px 26px',
          borderRadius: '999px',
          border: '2px solid #f7dc84',
          background: 'linear-gradient(180deg, #b8681f 0%, #83420e 100%)',
          color: '#fff8e7',
          fontSize: '18px',
          fontWeight: 800,
          letterSpacing: '0.3px',
          boxShadow: '0 10px 26px rgba(0, 0, 0, 0.55), inset 0 2px 0 rgba(255, 245, 200, 0.35)',
          cursor: 'pointer',
          transition: 'transform 0.15s ease',
        }}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(0.94)';
        }}
        onPointerUp={(e) => {
          (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
        }}
      >
        <MonoIcon name="chapter" size={22} />
        <span>Tổng quan</span>
      </button>
    </div>
  );
};
