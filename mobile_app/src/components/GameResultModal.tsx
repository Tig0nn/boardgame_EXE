import { useEffect, useRef } from 'react'
import { FinancialTerm } from '../../../src/components/FinancialTerm'
import { FoxLearningCard } from './FoxLearningCard'
import { goalProgress, totalWorth, victory } from '../../../src/game/selectors'
import { money } from '../../../src/game/format'
import type { GameState } from '../../../src/game/types'
import { FinancialReview } from '../../../src/components/FinancialReview'
import { hasBondCredit } from '../../../src/game/bond-credit'
import { evaluateFinancialHealth } from '../../../src/game/financial-health'
import { extractChapterOneCarryover } from '../../../src/game/master-session'
import { sound } from '../utils/audio'
import { assetUrl } from '../utils/assets'
import { EndgameWhatIf } from './EndgameWhatIf'

interface GameResultModalProps {
  game: GameState
  onRestart: () => void
  onHome?: () => void
  onClose?: () => void
  onExport: () => void
  onHelp?: () => void
  onNextChapter?: () => void
}

export function GameResultModal({
  game,
  onRestart,
  onHome,
  onClose,
  onExport,
  onHelp,
  onNextChapter,
}: GameResultModalProps) {
  const won = victory(game).won
  const { funds, target, percent: progress } = goalProgress(game)
  const carry = won && onNextChapter
    ? extractChapterOneCarryover(funds, game.portfolio.debt, game.obligations, game.pendingPayment?.remaining ?? 0)
    : null
  const healthReport = evaluateFinancialHealth(game)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  // Dynamic Victory / Defeat Particle Animation Canvas
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animationFrameId: number
    const dpr = window.devicePixelRatio || 1
    const width = canvas.clientWidth || 320
    const height = canvas.clientHeight || 105
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    type Particle = {
      x: number
      y: number
      vx: number
      vy: number
      size: number
      color: string
      alpha: number
      rotation?: number
      vRot?: number
    }

    const particles: Particle[] = []

    if (won) {
      // Confetti & Sparkling Stars for Victory
      const victoryColors = ['#fbbf24', '#f59e0b', '#10b981', '#34d399', '#ec4899', '#60a5fa', '#a855f7']
      for (let i = 0; i < 35; i++) {
        particles.push({
          x: width * 0.5 + (Math.random() - 0.5) * 70,
          y: 50 + (Math.random() - 0.5) * 25,
          vx: (Math.random() - 0.5) * 2.8,
          vy: Math.random() * -2.8 - 0.5,
          size: Math.random() * 3.5 + 2,
          color: victoryColors[Math.floor(Math.random() * victoryColors.length)],
          alpha: Math.random() * 0.7 + 0.3,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.08,
        })
      }
    } else {
      // Gentle Falling Rain for Defeat
      const rainColors = ['#93c5fd', '#60a5fa', '#38bdf8', '#bae6fd']
      for (let i = 0; i < 24; i++) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: -0.5 - Math.random() * 0.4,
          vy: 2.0 + Math.random() * 1.8,
          size: Math.random() * 7 + 5,
          color: rainColors[Math.floor(Math.random() * rainColors.length)],
          alpha: Math.random() * 0.4 + 0.25,
        })
      }
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height)

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        ctx.save()
        ctx.globalAlpha = p.alpha

        if (won) {
          p.x += p.vx
          p.y += p.vy
          p.vy += 0.05 // Gravity
          if (p.rotation !== undefined && p.vRot !== undefined) {
            p.rotation += p.vRot
          }

          // Reset confetti when falling below banner
          if (p.y > height + 8 || p.x < -8 || p.x > width + 8) {
            p.x = width * 0.5 + (Math.random() - 0.5) * 80
            p.y = 40 + (Math.random() - 0.5) * 15
            p.vx = (Math.random() - 0.5) * 2.6
            p.vy = Math.random() * -2.6 - 0.4
          }

          ctx.translate(p.x, p.y)
          if (p.rotation !== undefined) ctx.rotate(p.rotation)
          ctx.fillStyle = p.color
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8)
        } else {
          // Rain droplets
          p.x += p.vx
          p.y += p.vy

          if (p.y > height) {
            p.y = -8
            p.x = Math.random() * (width + 30)
          }

          ctx.strokeStyle = p.color
          ctx.lineWidth = 1.1
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(p.x + p.vx * 1.8, p.y + p.size)
          ctx.stroke()
        }

        ctx.restore()
      }

      animationFrameId = requestAnimationFrame(render)
    }

    render()

    return () => {
      cancelAnimationFrame(animationFrameId)
    }
  }, [won])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(12, 10, 8, 0.78)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        padding: '10px',
        boxSizing: 'border-box',
        animation: 'fadeIn 0.2s ease-out',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) {
          sound.playClick()
          onClose()
        }
      }}
    >
      {/* Strict Slim Mobile Container (w-[88%] max-w-[340px] h-[80vh] max-h-[660px]) */}
      <div
        className={`w-[88%] max-w-[340px] h-[80vh] max-h-[660px] mx-auto relative overflow-hidden flex flex-col rounded-[32px] bg-white shadow-2xl border-2 ${
          won ? 'border-amber-300/60' : 'border-indigo-200/60'
        } text-slate-800 game-result-container`}
        style={{
          width: '88%',
          maxWidth: '340px',
          height: '80vh',
          maxHeight: '660px',
          writingMode: 'horizontal-tb',
          textOrientation: 'mixed',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          borderRadius: '30px',
          overflow: 'hidden',
          backgroundColor: '#ffffff',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
          fontFamily: 'var(--font-body)',
          boxSizing: 'border-box',
        }}
      >
        {/* BANNER HEADER CÓ CANVAS PARTICLES - TINH GỌN (HEIGHT: 105px) */}
        <div
          style={{
            position: 'relative',
            height: '105px',
            flexShrink: 0,
            background: won
              ? 'linear-gradient(180deg, #fef3c7 0%, #fde68a 55%, #fcd34d 100%)'
              : 'linear-gradient(180deg, #e0e7ff 0%, #c7d2fe 55%, #a5b4fc 100%)',
            borderBottom: won ? '1.5px solid #f59e0b' : '1.5px solid #818cf8',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '8px 12px 6px',
            overflow: 'hidden',
          }}
        >
          {/* Canvas Hạt Pháo Hoa / Mưa Rơi */}
          <canvas
            ref={canvasRef}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          />

          {/* Nút thoát góc trên bên phải nếu có */}
          {onClose && (
            <button
              onClick={() => {
                sound.playClick()
                onClose()
              }}
              title="Đóng Bảng"
              aria-label="Đóng"
              style={{
                position: 'absolute',
                top: '8px',
                right: '10px',
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'rgba(0, 0, 0, 0.08)',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#475569',
                fontSize: '13px',
                fontWeight: 900,
                zIndex: 10,
                transition: 'transform 0.15s ease',
              }}
              onPointerDown={(e) => {
                (e.currentTarget as HTMLElement).style.transform = 'scale(0.9)'
              }}
              onPointerUp={(e) => {
                (e.currentTarget as HTMLElement).style.transform = 'scale(1)'
              }}
            >
              ✕
            </button>
          )}

          {/* Vòng & Vòng Chơi Kicker */}
          <span
            style={{
              fontSize: '10px',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: won ? '#b45309' : '#4338ca',
              zIndex: 2,
              marginBottom: '1px',
            }}
          >
            VÒNG {game.lap}/{game.totalLaps} · {won ? 'HOÀN THÀNH' : 'KẾT THÚC'}
          </span>

          {/* Huy hiệu Medal Mascot */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 2,
              margin: '2px 0 4px',
            }}
          >
            {won ? (
              <img
                src={assetUrl('assets/winner-goal-icon.png')}
                alt="Chiến thắng"
                style={{
                  width: '44px',
                  height: '44px',
                  objectFit: 'contain',
                  filter: 'contrast(1.18) brightness(1.08) drop-shadow(0 4px 10px rgba(245, 158, 11, 0.65))',
                }}
              />
            ) : (
              <img
                src={assetUrl('assets/loser-icon.png')}
                alt="Thất bại"
                style={{
                  width: '38px',
                  height: '38px',
                  objectFit: 'contain',
                  filter: 'contrast(1.15) drop-shadow(0 3px 8px rgba(99, 102, 241, 0.45))',
                }}
              />
            )}
          </div>

          {/* Tiêu đề Banner dạng Huy hiệu */}
          <div
            style={{
              background: won
                ? 'linear-gradient(90deg, #d97706, #b45309)'
                : 'linear-gradient(90deg, #4f46e5, #4338ca)',
              color: '#ffffff',
              padding: '2.5px 11px',
              borderRadius: '16px',
              fontSize: '12px',
              fontWeight: 900,
              letterSpacing: '0.02em',
              boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
              zIndex: 2,
              whiteSpace: 'nowrap',
            }}
          >
            {won
              ? 'CHIẾN THẮNG RỰC RỠ!'
              : game.termination === 'insolvent'
              ? 'HẸN MỘT HÀNH TRÌNH MỚI!'
              : 'TIẾC QUÁ, THỬ LẠI NHÉ!'}
          </div>
        </div>

        {/* THÂN BẢNG CUỘN (SCROLLABLE BODY - TINH GỌN PX-3.5) */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '10px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            boxSizing: 'border-box',
          }}
        >
          {/* Thông điệp phụ */}
          <p
            style={{
              margin: '0 0 2px',
              fontSize: '11.5px',
              textAlign: 'center',
              color: '#475569',
              fontWeight: 600,
              lineHeight: 1.35,
            }}
          >
            {won
              ? 'Bạn đã hoàn thành đủ các vòng và huy động thành công mục tiêu 90M!'
              : game.termination === 'insolvent'
              ? `Hành trình dừng vì còn thiếu ${money(
                  game.pendingPayment?.remaining ?? 0
                )}; không còn nguồn thanh toán khả dụng.`
              : `Còn thiếu ${money(Math.max(0, target - funds))} để chạm mốc mục tiêu 90M.`}
          </p>

          {/* CARD CHỈ SỐ: NGUỒN TIỀN VỀ ĐÍCH */}
          <div
            style={{
              background: '#f8fafc',
              border: '1.5px solid #e2e8f0',
              borderRadius: '16px',
              padding: '8px 11px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#64748b' }}>
                <FinancialTerm term="proceeds">Nguồn tiền về đích</FinancialTerm>
              </span>
              <span style={{ fontSize: '10px', color: '#94a3b8' }}>Sau phí & nợ</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
              <strong
                style={{
                  fontSize: '18px',
                  fontWeight: 900,
                  color: won ? '#047857' : '#1e293b',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {money(funds)}
              </strong>
              <span style={{ fontSize: '11.5px', fontWeight: 700, color: '#64748b' }}>
                / {money(target)}
              </span>
            </div>

            {/* Thanh tiến trình bo tròn */}
            <div
              style={{
                width: '100%',
                height: '7px',
                background: '#e2e8f0',
                borderRadius: '8px',
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              <div
                style={{
                  width: `${Math.min(100, Math.max(0, progress))}%`,
                  height: '100%',
                  background: won
                    ? 'linear-gradient(90deg, #10b981, #059669)'
                    : 'linear-gradient(90deg, #f59e0b, #ea580c)',
                  borderRadius: '8px',
                  transition: 'width 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)',
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '10.5px',
                fontWeight: 700,
                color: '#64748b',
              }}
            >
              <span>{Math.round(progress)}% mục tiêu</span>
              <span>{won ? '✅ Đạt chỉ tiêu' : '⚠️ Chưa hoàn tất'}</span>
            </div>
          </div>

          {/* BÁO CÁO SỨC KHỎE TÀI CHÍNH (POST-GAME FINANCIAL HEALTH REPORT) */}
          <div
            style={{
              background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
              border: won ? '2px solid #f59e0b' : '2px solid #64748b',
              borderRadius: '16px',
              padding: '12px',
              color: '#f8fafc',
              boxShadow: '0 4px 14px rgba(0,0,0,0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            {/* Header: Điểm số & Xếp hạng */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontSize: '10px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  HỒ SƠ TƯ DUY TÀI CHÍNH
                </span>
                <div style={{ fontSize: '14px', fontWeight: 900, color: '#fef08a' }}>
                  {healthReport.title}
                </div>
              </div>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  background: won
                    ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                    : 'linear-gradient(135deg, #64748b 0%, #475569 100%)',
                  border: '2px solid #ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                }}
              >
                <span style={{ fontSize: '18px', fontWeight: 900, lineHeight: 1, color: '#ffffff' }}>
                  {healthReport.grade}
                </span>
                <span style={{ fontSize: '8px', fontWeight: 800, color: '#fef3c7' }}>
                  {healthReport.overallScore}/100
                </span>
              </div>
            </div>

            {/* Verdict */}
            <p style={{ margin: 0, fontSize: '11px', color: '#cbd5e1', lineHeight: 1.35 }}>
              {healthReport.verdict}
            </p>

            {/* 4 Trụ Cột Tài Chính */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '2px' }}>
              <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: '10px', padding: '6px 8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#94a3b8' }}>
                  <span>🛡️ Dòng Tiền & Runway</span>
                  <strong style={{ color: '#38bdf8' }}>{healthReport.pillarScores.cashflowScore}/25</strong>
                </div>
                <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', marginTop: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${(healthReport.pillarScores.cashflowScore / 25) * 100}%`, height: '100%', background: '#38bdf8' }} />
                </div>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: '10px', padding: '6px 8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#94a3b8' }}>
                  <span>📊 Đa Dạng Hóa</span>
                  <strong style={{ color: '#a78bfa' }}>{healthReport.pillarScores.diversificationScore}/25</strong>
                </div>
                <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', marginTop: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${(healthReport.pillarScores.diversificationScore / 25) * 100}%`, height: '100%', background: '#a78bfa' }} />
                </div>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: '10px', padding: '6px 8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#94a3b8' }}>
                  <span>🚀 Hiệu Suất Sinh Lời</span>
                  <strong style={{ color: '#34d399' }}>{healthReport.pillarScores.growthScore}/25</strong>
                </div>
                <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', marginTop: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${(healthReport.pillarScores.growthScore / 25) * 100}%`, height: '100%', background: '#34d399' }} />
                </div>
              </div>

              <div style={{ background: 'rgba(255,255,255,0.06)', borderRadius: '10px', padding: '6px 8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: '#94a3b8' }}>
                  <span>⚖️ Quản Trị Rủi Ro</span>
                  <strong style={{ color: '#fbbf24' }}>{healthReport.pillarScores.riskControlScore}/25</strong>
                </div>
                <div style={{ width: '100%', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '4px', marginTop: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${(healthReport.pillarScores.riskControlScore / 25) * 100}%`, height: '100%', background: '#fbbf24' }} />
                </div>
              </div>
            </div>

            {/* Bước Ngoặt Then Chốt nếu có */}
            {healthReport.keyTurningPoints.length > 0 && (
              <div style={{ marginTop: '2px', borderTop: '1px dashed rgba(255,255,255,0.15)', paddingTop: '6px' }}>
                <span style={{ fontSize: '10px', fontWeight: 800, color: '#f59e0b', textTransform: 'uppercase' }}>
                  ⚡ BƯỚC NGOẶT THEN CHỐT:
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
                  {healthReport.keyTurningPoints.map((point, idx) => (
                    <div
                      key={idx}
                      style={{
                        fontSize: '10.5px',
                        lineHeight: 1.3,
                        color: point.impact === 'positive' ? '#a7f3d0' : '#fecaca',
                        background: point.impact === 'positive' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                        borderLeft: `3px solid ${point.impact === 'positive' ? '#10b981' : '#ef4444'}`,
                        padding: '3px 6px',
                        borderRadius: '0 6px 6px 0',
                      }}
                    >
                      <strong>{point.title}:</strong> {point.description}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ĐÁNH GIÁ TÀI CHÍNH (FINANCIAL REVIEW) */}
          <div style={{ fontSize: '11.5px' }}>
            <EndgameWhatIf game={game} />
            <FinancialReview game={game} />
          </div>

          {/* ACCORDION: CÁO EXE — HỌC TÀI CHÍNH OFFLINE */}
          <details className="result-accordion" style={{ margin: 0, padding: '7px 10px' }}>
            <summary>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800 }}>
                <img
                  src={assetUrl('assets/ai-coach-icon.png')}
                  alt="Cáo EXE"
                  style={{
                    width: '20px',
                    height: '20px',
                    objectFit: 'contain',
                    filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.25))',
                  }}
                />
                <span>🦊 Cáo EXE · Học từ ván chơi</span>
              </span>
              <span style={{ fontSize: '9.5px', color: '#94a3b8' }}>▼</span>
            </summary>
            <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px dashed #e2e8f0' }}>
              <FoxLearningCard game={game} />
            </div>
          </details>

          {/* ACCORDION: CHI TIẾT KẾT QUẢ & LƯU NHẬT KÝ */}
          <details className="result-accordion" style={{ margin: 0, padding: '7px 10px' }}>
            <summary>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 800 }}>
                <img
                  src={assetUrl('assets/history-icon.png')}
                  alt="Nhật ký"
                  style={{
                    width: '20px',
                    height: '20px',
                    objectFit: 'contain',
                    filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.25))',
                  }}
                />
                <span>Chi tiết số liệu & Lưu nhật ký</span>
              </span>
              <span style={{ fontSize: '9.5px', color: '#94a3b8' }}>▼</span>
            </summary>
            <div
              style={{
                marginTop: '6px',
                paddingTop: '6px',
                borderTop: '1px dashed #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '5px',
                fontSize: '11px',
                lineHeight: 1.4,
                color: '#475569',
              }}
            >
              <p style={{ margin: 0 }}>
                Nguồn tiền về đích bao gồm tiền mặt, gốc tiết kiệm rút được và tiền bán tài sản tài
                chính theo thị giá sau phí, trừ toàn bộ nợ và khoản phải trả.
              </p>
              <p style={{ margin: 0 }}>
                <strong>
                  <FinancialTerm term="netWorth" />:
                </strong>{' '}
                {money(totalWorth(game))} · <strong>Tiền mặt:</strong> {money(game.portfolio.cash)}
              </p>
              <p style={{ margin: 0 }}>
                Vốn kinh doanh chưa bán và lãi tiết kiệm chưa trả không tính vào nguồn tiền về đích.
              </p>
              {hasBondCredit(game) && (
                <p style={{ margin: 0 }}>
                  <FinancialTerm term="coupon" /> và gốc đang chờ trả không được cộng thêm. Trái
                  phiếu chỉ tính tiền có thể bán nhận sau phí; khoản nợ vỡ nợ không có giá bán.
                </p>
              )}

              <button
                onClick={() => {
                  sound.playClick()
                  onExport()
                }}
                style={{
                  marginTop: '3px',
                  padding: '6px 10px',
                  borderRadius: '9px',
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#1e293b',
                  fontWeight: 700,
                  fontSize: '11px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                }}
              >
                <img
                  src={assetUrl('assets/history-icon.png')}
                  alt="Lưu nhật ký"
                  style={{ width: '14px', height: '14px', objectFit: 'contain' }}
                />
                <span>Lưu nhật ký hành trình (JSON)</span>
              </button>
            </div>
          </details>

          {/* Nút trợ giúp / sổ tay nếu có */}
          {onHelp && (
            <div style={{ textAlign: 'center', marginTop: '1px' }}>
              <button
                onClick={() => {
                  sound.playClick()
                  onHelp()
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#64748b',
                  fontSize: '11px',
                  cursor: 'pointer',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  textDecoration: 'underline',
                }}
              >
                <img
                  src={assetUrl('assets/guide-new-icon.png')}
                  alt="Sổ tay"
                  style={{ width: '14px', height: '14px', objectFit: 'contain' }}
                />
                <span>Xem lại Sổ Tay Luật Chơi</span>
              </button>
            </div>
          )}
        </div>

        {/* CHÂN TRANG HÀNH ĐỘNG CỐ ĐỊNH (FIXED ACTION FOOTER - COMPACT) */}
        <div
          style={{
            padding: '8px 12px 10px 12px',
            background: 'rgba(255, 255, 255, 0.98)',
            borderTop: '1px solid #f1f5f9',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            flexShrink: 0,
            boxSizing: 'border-box',
          }}
        >
          {/* Nút sang Chương 2 khi thắng Chương 1 */}
          {carry && onNextChapter && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '2px' }}>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#065f46',
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  borderRadius: '10px',
                  padding: '5px 8px',
                  textAlign: 'center',
                }}
              >
                Mang sang Chương 2: <strong>{money(carry.cash)}</strong> tiền mặt
                {carry.debt > 0 ? <> · <strong style={{ color: '#b91c1c' }}>{money(carry.debt)}</strong> nợ</> : ' · Sạch nợ'}
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.playClick()
                  onNextChapter()
                }}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  border: 'none',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#ffffff',
                  fontFamily: 'var(--font-body)',
                  fontSize: '14px',
                  fontWeight: 800,
                  boxShadow: '0 4px 12px rgba(5, 150, 105, 0.35)',
                  cursor: 'pointer',
                }}
              >
                Tiếp Tục Sang Chương 2 ➔
              </button>
            </div>
          )}

          {/* Nút chính: Thử lại ván mới */}
          <button
            className="btn-glossy-orange"
            style={{ padding: '8px 12px', fontSize: '14px' }}
            onClick={() => {
              sound.playClick()
              onRestart()
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <img
                src={assetUrl(won ? 'assets/winner-goal-icon.png' : 'assets/reset-play.png')}
                alt=""
                style={{ width: '18px', height: '18px', objectFit: 'contain' }}
              />
              <span>{won ? 'Chơi Ván Mới' : 'Thử Lại Ván Mới'}</span>
            </span>
          </button>

          {/* Hàng 2: Về màn hình chờ & Xem lại bàn cờ */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', width: '100%' }}>
            {onHome && (
              <button
                className="btn-pill-subtle"
                style={{ padding: '7px 8px', fontSize: '12px' }}
                onClick={() => {
                  sound.playClick()
                  onHome()
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                  <img
                    src={assetUrl('assets/nut-home.PNG')}
                    onError={(e) => {
                      e.currentTarget.src = assetUrl('assets/nut-home-guide.png')
                    }}
                    alt="Màn hình chờ"
                    style={{ width: '16px', height: '16px', objectFit: 'contain' }}
                  />
                  <span>Màn Hình Chờ</span>
                </span>
              </button>
            )}

            {onClose && (
              <button
                className="btn-outline-subtle"
                style={{ padding: '7px 8px', fontSize: '12px' }}
                onClick={() => {
                  sound.playClick()
                  onClose()
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <img
                    src={assetUrl('assets/search-board-icon.png')}
                    alt="Xem bàn cờ"
                    style={{
                      width: '15px',
                      height: '15px',
                      objectFit: 'contain',
                      filter: 'contrast(1.2) brightness(1.05) drop-shadow(0 1px 2px rgba(0,0,0,0.3))',
                    }}
                  />
                  <span>Xem Bàn Cờ</span>
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
