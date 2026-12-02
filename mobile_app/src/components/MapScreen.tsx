import React, { useState, useRef, useEffect } from 'react';
import type { ChapterId } from '../../../src/data/chapters.ts';
import type { ChapterView } from '../../../src/game/master-session.ts';
import {
  MAP_1_NODES,
  type MapNodeConfig,
} from '../game/map-progress';
import { MapTopHud } from './MapTopHud';
import { MapBottomDock } from './MapBottomDock';
import { sound } from '../utils/audio';
import { assetUrl } from '../utils/assets';

interface MapScreenProps {
  onBack: () => void;
  onSelectChapter: (chapterId: ChapterId) => void;
  onOpenSettings: () => void;
  onOpenOverview: () => void;
  chapters: ChapterView[];
  isMuted?: boolean;
  onToggleMute?: () => void;
}

export const MapScreen: React.FC<MapScreenProps> = ({
  onBack,
  onSelectChapter,
  onOpenSettings,
  onOpenOverview,
  chapters,
  isMuted = false,
  onToggleMute,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Tự động định vị camera cuộn về Đảo 1 (vùng xuất phát) khi mở màn hình
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 728;
    }
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 2400);
  };

  const chapterForNode = (node: MapNodeConfig): ChapterView | undefined =>
    chapters.find(chapter => chapter.number === node.stageNumber);

  const lockLabel = (chapter: ChapterView | undefined, stageNumber: number): string => {
    if (!chapter || chapter.lockReason === 'coming-soon') {
      return chapter?.requiredTier === 'pro' ? 'PRO · Đang cập nhật' : 'Đang cập nhật';
    }
    if (chapter.lockReason === 'pro') return 'Cần PlayBoard Pro';
    if (chapter.lockReason === 'progression') return `Xong Chương ${Math.max(1, stageNumber - 1)} để mở`;
    return 'Đang cập nhật';
  };

  const handleNodeClick = (node: MapNodeConfig, chapter: ChapterView | undefined) => {
    sound.playClick();
    if (!chapter || chapter.locked) {
      if (chapter?.lockReason === 'coming-soon') {
        showToast(`Chương ${node.stageNumber} (${chapter.title}): Đang cập nhật!`);
      } else if (chapter?.lockReason === 'pro') {
        showToast(`Chương ${node.stageNumber} cần PlayBoard Pro (29.000đ/30 ngày) — Vào Cài đặt để xem Premium!`);
      } else if (chapter?.lockReason === 'progression') {
        showToast(`Hoàn thành Chương ${Math.max(1, node.stageNumber - 1)} để mở Chương ${node.stageNumber}!`);
      } else {
        showToast(`Chương ${node.stageNumber}: Đang cập nhật!`);
      }
      return;
    }
    onSelectChapter(chapter.id);
  };

  return (
    <div
      className="map-screen-root relative select-none overflow-hidden"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#0ea5e9',
        fontFamily: 'var(--font-body)',
        userSelect: 'none',
        boxSizing: 'border-box',
        pointerEvents: 'auto',
      }}
    >
      {/* 1. KHUNG CUỘN DỌC BẢN ĐỒ (SCROLLABLE MAP CANVAS 100% x 2400px) */}
      <div
        ref={scrollContainerRef}
        className="map-scroll-viewport select-none"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          zIndex: 1,
        }}
      >
        <div
          className="map-canvas-content relative"
          style={{
            position: 'relative',
            width: '100%',
            minWidth: '100%',
            height: '2400px',
            background: '#0284c7',
          }}
        >
          <img
            src={assetUrl('assets/map-no-nodes.webp')}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = assetUrl('assets/map-no-nodes.jpg');
            }}
            alt="Bản đồ phiêu lưu 5 Chương"
            className="pointer-events-none select-none"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'fill',
              zIndex: 0,
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              top: '5%',
              left: '10%',
              width: '320px',
              height: '160px',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0) 70%)',
              pointerEvents: 'none',
              filter: 'blur(20px)',
            }}
          />

          {/* 5 ĐẢO TƯƠNG ỨNG 5 CHƯƠNG TRONG CAMPAIGN REGISTRY */}
          {MAP_1_NODES.map((node) => {
            const chapter = chapterForNode(node);
            const isCompleted = chapter?.progress === 'completed';
            const isLocked = !chapter || chapter.locked;
            const isActive = !isLocked && !isCompleted;

            return (
              <div
                key={node.id}
                data-node-id={node.id}
                data-testid={`map-node-${node.id}`}
                onClick={() => handleNodeClick(node, chapter)}
                style={{
                  position: 'absolute',
                  top: `${node.y}%`,
                  left: `${node.x}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: !isLocked ? 30 : 20,
                  cursor: isLocked ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                {isActive && (
                  <div
                    style={{
                      position: 'absolute',
                      top: '-68px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      animation: 'activePinFloat 1.3s infinite ease-in-out alternate',
                      zIndex: 35,
                      pointerEvents: 'none',
                    }}
                  >
                    <img
                      src={assetUrl('assets/pin-map.png')}
                      alt="Vị trí hiện tại"
                      style={{
                        width: '64px',
                        height: '64px',
                        objectFit: 'contain',
                        filter: 'drop-shadow(0 8px 14px rgba(0,0,0,0.75))',
                      }}
                    />
                  </div>
                )}

                {isActive && (
                  <div
                    style={{
                      position: 'absolute',
                      width: '176px',
                      height: '176px',
                      borderRadius: '50%',
                      background: 'radial-gradient(circle, rgba(34, 197, 94, 0.45) 0%, rgba(34, 197, 94, 0) 70%)',
                      animation: 'pulseHalo 1.8s infinite ease-out',
                      pointerEvents: 'none',
                    }}
                  />
                )}

                <div
                  className={`floating-node-container ${isActive ? 'active-floating-node' : ''}`}
                  style={{
                    position: 'relative',
                    width: '136px',
                    height: '136px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.3s ease',
                    cursor: isLocked ? 'not-allowed' : 'pointer',
                    animation: isActive ? 'nodePulseGlow 2.2s infinite ease-in-out alternate' : 'none',
                    filter: isActive
                      ? 'drop-shadow(0 0 20px rgba(34, 197, 94, 0.85)) drop-shadow(0 8px 16px rgba(0, 0, 0, 0.55))'
                      : isLocked
                        ? 'brightness(0.18) contrast(1.15) grayscale(100%) drop-shadow(0 6px 14px rgba(0, 0, 0, 0.75))'
                        : 'drop-shadow(0 0 16px rgba(245, 158, 11, 0.75)) drop-shadow(0 8px 16px rgba(0, 0, 0, 0.55))',
                    opacity: isLocked ? 0.78 : 1,
                  }}
                  onPointerDown={(e) => {
                    if (!isLocked) (e.currentTarget as HTMLElement).style.transform = 'scale(0.92)';
                  }}
                  onPointerUp={(e) => {
                    if (!isLocked) (e.currentTarget as HTMLElement).style.transform = 'scale(1)';
                  }}
                >
                  <img
                    src={assetUrl(`assets/map-chapter-${node.stageNumber}.png`)}
                    onError={(e) => {
                      const img = e.currentTarget as HTMLImageElement;
                      if (!img.src.endsWith('.webp')) {
                        img.src = assetUrl(`assets/map-chapter-${node.stageNumber}.webp`);
                      } else {
                        img.src = assetUrl(`assets/nodes/node-${node.stageNumber}.png`);
                      }
                    }}
                    alt={`Chương ${node.stageNumber}`}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      display: 'block',
                      pointerEvents: 'none',
                    }}
                  />

                  {isCompleted && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '4px',
                        right: '4px',
                        background: '#f59e0b',
                        borderRadius: '50%',
                        width: '32px',
                        height: '32px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '2px solid #ffffff',
                        boxShadow: '0 3px 8px rgba(0,0,0,0.6)',
                        pointerEvents: 'none',
                      }}
                    >
                      <span style={{ fontSize: '18px', lineHeight: 1 }}>🏆</span>
                    </div>
                  )}
                </div>

                {chapter && (
                  <div
                    style={{
                      marginTop: '6px',
                      background: 'rgba(15, 23, 42, 0.88)',
                      border: `1.5px solid ${isLocked ? 'rgba(148, 163, 184, 0.3)' : 'rgba(251, 191, 36, 0.65)'}`,
                      padding: '3px 12px',
                      borderRadius: '14px',
                      boxShadow: '0 4px 10px rgba(0, 0, 0, 0.6)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backdropFilter: 'blur(4px)',
                      pointerEvents: 'none',
                    }}
                  >
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 800,
                        color: isLocked ? '#fbbf24' : '#fef3c7',
                        letterSpacing: '0.3px',
                        lineHeight: 1.2,
                        whiteSpace: 'nowrap',
                        fontFamily: 'var(--font-body)',
                      }}
                    >
                      {isLocked ? lockLabel(chapter, node.stageNumber) : chapter.title}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. HIỆU ỨNG MỜ GRADIENT ĐẦU TRANG */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '180px',
          background: 'linear-gradient(180deg, rgba(10, 25, 45, 0.78) 0%, rgba(10, 25, 45, 0) 100%)',
          pointerEvents: 'none',
          zIndex: 35,
        }}
      />

      {/* 3. TOP HUD CỐ ĐỊNH */}
      <MapTopHud
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        isMuted={isMuted}
        onToggleMute={onToggleMute}
      />

      {/* 4. DUY NHẤT 1 NÚT TỔNG QUAN Ở ĐÁY BẢN ĐỒ */}
      <MapBottomDock onOpenOverview={onOpenOverview} />

      {/* 5. TOAST THÔNG BÁO NHANH */}
      {toastMessage && (
        <div
          role="status"
          style={{
            position: 'absolute',
            bottom: '110px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.96)',
            color: '#fef3c7',
            padding: '10px 20px',
            borderRadius: '20px',
            border: '2px solid #f59e0b',
            boxShadow: '0 12px 30px rgba(0,0,0,0.8)',
            fontSize: '15px',
            fontWeight: 800,
            fontFamily: 'var(--font-body)',
            zIndex: 100,
            maxWidth: '90%',
            textAlign: 'center',
            animation: 'fadeIn 0.2s ease',
          }}
        >
          {toastMessage}
        </div>
      )}

      <style>{`
        .map-scroll-viewport::-webkit-scrollbar {
          display: none;
        }
        @keyframes activePinFloat {
          0% { transform: translateY(0); }
          100% { transform: translateY(-12px); }
        }
        @keyframes pulseHalo {
          0% { transform: scale(0.9); opacity: 0.85; }
          100% { transform: scale(1.42); opacity: 0; }
        }
        @keyframes nodePulseGlow {
          0% {
            transform: scale(1);
            filter: drop-shadow(0 0 16px rgba(34, 197, 94, 0.75)) drop-shadow(0 8px 16px rgba(0, 0, 0, 0.55));
          }
          100% {
            transform: scale(1.04);
            filter: drop-shadow(0 0 28px rgba(34, 197, 94, 0.95)) drop-shadow(0 10px 20px rgba(0, 0, 0, 0.6));
          }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translate(-50%, 10px); }
          to { opacity: 1; transform: translate(-50%, 0); }
        }
      `}</style>
    </div>
  );
};

export const MapSelectScreen = MapScreen;
