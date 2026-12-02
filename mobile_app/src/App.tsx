import { localizeNarrative } from '../../src/components/glossary'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import tilesData from './data/tiles.json'
import { boardFor } from '../../src/data/board'
import { goalProgress } from '../../src/game/selectors'
import { money } from '../../src/game/format'
import { Modal } from '../../src/components/Modal'
import { MobileContainer } from './components/MobileContainer'
import { TopHud } from './components/TopHud'
import { BoardView } from './components/BoardView'
import { Dice3D } from './components/Dice3D'
import { BottomControls } from './components/BottomControls'
import { FloatingMoney } from './components/FloatingMoney'
import type { MoneyParticle } from './components/FloatingMoney'
import { GameSetup } from './components/GameSetup'
import { GamePhase } from './components/GamePhase'
import { createMvpMobileGame, createMobileSession, movementPath } from './game/session'
import { trackedSession } from './analytics/session'
import { webAnalytics } from './analytics/runtime'
import { observeChapterStart, observeChapterTransition } from './analytics/chapters'
import type { MobileCommand } from './game/session'
import { sound } from './utils/audio'
import { isAutoShowRulesEnabled } from './game/rules-settings'
import './engine-ui.css'
import './core-mvp.css'
import './medieval-theme.css'
import { UnifiedGameGuide } from './components/UnifiedGameGuide'
import tilesB18Data from './data/tiles-b18.json'
import { loadGameLocally, saveGameLocally, GAME_SAVE_KEY } from '../../src/game/saved-game'
import { preloadGameAssets } from './utils/preloader'
import { assetUrl } from './utils/assets'
import { EntranceScreen } from './components/EntranceScreen'
import { UnifiedManagementSheet } from './components/UnifiedManagementSheet'
import { SettingsModal } from './components/SettingsModal'
import { hasSeenTutorial } from './game/onboarding'
import { MapScreen } from './components/MapScreen'
import { CHAPTERS } from '../../src/data/chapters.ts'
import type { ChapterId } from '../../src/data/chapters.ts'
import { extractChapterOneCarryover, MasterSessionManager, migrateLegacyChapterOneSave } from '../../src/game/master-session.ts'
import { TrialEntitlementAdapter, type ProLicenseRecord } from '../../src/game/entitlements.ts'
import { applyMergedLicenseToSnapshot, type CloudSaveBundle } from '../../src/game/cloud-sync.ts'
import type { SubscriptionTier } from '../../src/data/chapters.ts'
import { verifyProLicenseApi } from './utils/proApi'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/authContext'
import { SaveConflictModal } from './components/SaveConflictModal'
import { FoxLearningCard } from './components/FoxLearningCard'
import { evaluateMascotSignals, type MascotInsight } from './game/mascot-coach'
import { liquidatableFunds, victory } from '../../src/game/selectors.ts'
import type { ChapterRunState } from '../../src/game/chapter-runtime.ts'
import {
  computeCoffeeLiquidationCash,
  createCoffeeRun,
  isCoffeeRunState,
  reduceCoffeeRun,
  type CoffeeAction,
  type CoffeeRunState,
} from '../../src/game/chapter2-coffee/index.ts'
import {
  computeStocksLiquidationCash,
  createStocksRun,
  isStocksRunState,
  reduceStocksRun,
  type StocksAction,
  type StocksRunState,
} from '../../src/game/chapter3-stocks/index.ts'
import {
  computeCrisisLiquidationCash,
  createCrisisRun,
  isCrisisRunState,
  reduceCrisisRun,
  type CrisisAction,
  type CrisisRunState,
} from '../../src/game/chapter4-crisis/index.ts'
import {
  createGrowthRun,
  isGrowthRunState,
  reduceGrowthRun,
  type GrowthAction,
  type GrowthRunState,
} from '../../src/game/chapter5-growth/index.ts'
import type { GameState } from '../../src/game/types.ts'
const CampaignLibrary = lazy(() => import('./components/CampaignLibrary').then(module => ({ default: module.CampaignLibrary })))
const ChapterIntro = lazy(() => import('./components/ChapterIntro').then(module => ({ default: module.ChapterIntro })))
const ChapterRunScreen = lazy(() => import('./components/ChapterRunScreen').then(module => ({ default: module.ChapterRunScreen })))
const Chapter2CoffeeScreen = lazy(() => import('./components/Chapter2CoffeeScreen').then(module => ({ default: module.Chapter2CoffeeScreen })))
const Chapter3StocksScreen = lazy(() => import('./components/Chapter3StocksScreen').then(module => ({ default: module.Chapter3StocksScreen })))
const Chapter4CrisisScreen = lazy(() => import('./components/Chapter4CrisisScreen').then(module => ({ default: module.Chapter4CrisisScreen })))
const Chapter5GrowthScreen = lazy(() => import('./components/Chapter5GrowthScreen').then(module => ({ default: module.Chapter5GrowthScreen })))
const GameOverviewModal = lazy(() => import('./components/GameOverviewModal').then(module => ({ default: module.GameOverviewModal })))
const ChapterRulebookModal = lazy(() => import('./components/ChapterRulebookModal').then(module => ({ default: module.ChapterRulebookModal })))
const CampaignInventorySheet = lazy(() => import('./components/CampaignInventorySheet').then(module => ({ default: module.CampaignInventorySheet })))
import { createCampaignRun, isCampaignRunState, reduceCampaignRun, type PlayableChapterId } from './game/campaign-engines'

// Coordinates are artwork metadata; category/order/labels come from the official C20 or B18 board.
const coordinatesFor = (board: ReturnType<typeof boardFor>) => {
  const source = board.length === 18 ? tilesB18Data : tilesData
  return board.map((tile, i) => ({ ...source[i], ...tile }))
}
const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
type Session = ReturnType<typeof createMobileSession>

export function GameExperience({ session, onRestart, onHome, onHelp, helpOpen = false, onCheckpoint, onNextChapter, tier = 'free', proLicense = null, onVerifiedProLicense, onActivatePro, onDeactivatePro }: {
  session: Session;
  onRestart: () => void;
  onHome?: () => void;
  onHelp?: () => void;
  helpOpen?: boolean;
  onCheckpoint?: (game: ReturnType<Session['getSnapshot']>) => void;
  onNextChapter?: () => void;
  tier?: SubscriptionTier;
  proLicense?: ProLicenseRecord | null;
  onVerifiedProLicense?: (license: ProLicenseRecord) => void;
  onActivatePro?: () => void;
  onDeactivatePro?: () => void;
}) {
  // React subscribes to immutable engine snapshots: https://react.dev/reference/react/useSyncExternalStore
  const game = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const coordinates = coordinatesFor(boardFor(game))
  const [animation, setAnimation] = useState<'dice' | 'pause' | 'moving' | null>(null)
  const [animatedTile, setAnimatedTile] = useState(0)
  const [overlay, setOverlay] = useState<'portfolio' | 'log' | null>(null)
  const [dismissResult, setDismissResult] = useState(false)
  const [muted, setMuted] = useState(false)
  const [notice, setNotice] = useState('')
  const [particles, setParticles] = useState<MoneyParticle[]>([])
  const [diceSealValue, setDiceSealValue] = useState<number | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [foxOpen, setFoxOpen] = useState(false)
  const [foxInsight, setFoxInsight] = useState<MascotInsight | null>(null)
  const previousFoxGame = useRef(game)
  useEffect(() => {
    const previous = previousFoxGame.current
    if (previous !== game) {
      const latest = evaluateMascotSignals(previous, game)[0]
      if (latest) setFoxInsight(latest)
      previousFoxGame.current = game
    }
  }, [game])
  const busy = useRef(false)
  const generation = useRef(0)
  const particleId = useRef(0)
  const nextActionAt = useRef(0)
  const isDangerZone = game.portfolio.cash < 5_000_000 && game.phase !== 'finished'
  const prevCash = useRef(game.portfolio.cash)

  useEffect(() => {
    if (isDangerZone && prevCash.current >= 5_000_000) {
      sound.playHeartbeatTension()
    }
    prevCash.current = game.portfolio.cash
  }, [game.portfolio.cash, isDangerZone])

  useEffect(() => () => { generation.current++ }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!saveGameLocally(game)) {
        setNotice('Không lưu tự động được trên trình duyệt này. Hãy xuất nhật ký trong Ví để giữ ván. Khi đóng hoặc tải lại trang, các lượt chưa lưu có thể mất.')
      } else {
        onCheckpoint?.(game)
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [game, onCheckpoint])

  useEffect(() => {
    const unlock = () => { sound.unlockAudio(); if (!sound.isMuted) sound.startBgm() }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  const send = (command: MobileCommand): boolean => {
    if (helpOpen || foxOpen || busy.current || Date.now() < nextActionAt.current) return false
    try {
      if (!session.dispatch(command, game)) return false
      // Reject the second click of a double tap even if a same-phase sheet has already rerendered.
      nextActionAt.current = Date.now() + 300
      setNotice('')
      sound.playClick()
      const delta = session.getSnapshot().portfolio.cash - game.portfolio.cash
      if (delta) {
        const id = String(++particleId.current)
        setParticles([{ id, text: `${delta > 0 ? '+' : ''}${money(delta)}`, type: delta > 0 ? 'gain' : 'loss', x: 470, y: 1100 }])
        if (delta > 0) sound.playCoin(); else sound.playPay()
      }
      return true
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không thể thực hiện hành động.')
      return false
    }
  }

  const rollDice = async () => {
    if (helpOpen || foxOpen || busy.current || Date.now() < nextActionAt.current || overlay || game.phase !== 'rolling') return
    busy.current = true
    const token = ++generation.current
    setAnimatedTile(game.position)
    setAnimation('dice')
    session.dispatch({ type: 'roll' }, game)
    const rolled = session.getSnapshot()
    sound.unlockAudio(); sound.playDiceRoll(); sound.triggerHaptic('medium')
    await delay(800)
    if (token !== generation.current) return

    // Medieval Dice Seal Result Flourish
    setAnimation('pause')
    setDiceSealValue(rolled.dice)
    sound.playCoin()
    await delay(650)
    if (token !== generation.current) return
    setDiceSealValue(null)

    setAnimation('moving')
    for (const position of movementPath(game, rolled)) {
      sound.playHop(); sound.triggerHaptic('light')
      setAnimatedTile(position)
      await delay(280)
      if (token !== generation.current) return
    }
    busy.current = false
    setAnimation(null)
    sound.playEventShow()
  }

  const disabled = helpOpen || !!animation || !!overlay || game.phase !== 'rolling'
  const goal = goalProgress(game)
  const pieces = (
    <>
      <Dice3D
        value={game.dice || 1}
        isRolling={animation === 'dice'}
        isPawnMoving={animation === 'moving'}
        onRollClick={rollDice}
        disabled={disabled}
        isUpOnLawn={!!animation || (game.dice > 0 && game.phase !== 'rolling')}
      />
      <FloatingMoney particles={particles} />
      {diceSealValue !== null && (
        <div className="dice-toss-burst-container">
          <div className="dice-toss-burst-number">
            <span>+{diceSealValue}</span>
          </div>
        </div>
      )}
    </>
  )

  const toggleMute = () => {
    const next = !muted
    sound.isMuted = next
    setMuted(next)
    if (next) sound.stopBgm()
    else { sound.unlockAudio(); sound.startBgm() }
  }

  return (
    <>
      <MobileContainer
        overlay={
          <>
            {isDangerZone && (
              <div
                className="danger-zone-vignette"
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  zIndex: 28,
                }}
              />
            )}
            <TopHud
              cash={game.portfolio.cash}
              debt={game.portfolio.debt}
              lawfulProceeds={goal.funds}
              targetGoal={goal.target}
              isMuted={muted}
              lap={game.lap}
              totalLaps={game.totalLaps}
              onHelp={onHelp}
              helpDisabled={!!animation}
              onHome={onHome || onRestart}
              onToggleMute={toggleMute}
              onOpenSettings={() => setSettingsOpen(true)}
            />
            <BottomControls
              onRollClick={rollDice}
              disabled={disabled}
              lastDiceValue={game.dice || undefined}
              onBagClick={() => { if (!busy.current) setOverlay('portfolio') }}
              onGuideClick={() => { if (!busy.current) onHelp?.() }}
            />
            {!helpOpen && !animation && (
              <button
                type="button"
                aria-label="Mở Cáo EXE"
                onClick={() => setFoxOpen(true)}
                style={{
                  position: 'absolute',
                  right: '14px',
                  bottom: '105px',
                  zIndex: 48,
                  minHeight: '44px',
                  padding: '8px 12px',
                  borderRadius: '999px',
                  border: '2px solid #FDBA74',
                  background: '#FFF7ED',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.22)',
                  color: '#9A3412',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >🦊 Cáo EXE</button>
            )}
          </>
        }
      >
        <BoardView
          game={game}
          currentTileIndex={animation ? animatedTile : game.position}
          tileCoordinates={coordinates}
          lap={game.lap}
          totalLaps={game.totalLaps}
          isPawnMoving={animation === 'moving'}
          isDancing={!animation && game.phase === 'summary'}
        >
          {pieces}
        </BoardView>
      </MobileContainer>

      {foxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cáo EXE"
          onClick={() => setFoxOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15,23,42,0.7)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '16px' }}
        >
          <div
            onClick={event => event.stopPropagation()}
            style={{ boxSizing: 'border-box', width: '100%', maxWidth: '440px', maxHeight: '88vh', overflowY: 'auto', background: '#FFFFFF', borderRadius: '18px', padding: '16px', boxShadow: '0 18px 60px rgba(0,0,0,0.35)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
              <button type="button" onClick={() => setFoxOpen(false)} style={{ minHeight: '40px', border: 0, borderRadius: '10px', background: '#E2E8F0', padding: '8px 14px', cursor: 'pointer', fontWeight: 700 }}>Đóng</button>
            </div>
            <FoxLearningCard game={game} insight={foxInsight} />
          </div>
        </div>
      )}

      {!animation && !overlay && (!dismissResult || game.phase !== 'finished') && (
        <GamePhase
          game={game}
          send={send}
          onRestart={onRestart}
          onHome={onHome}
          onHelp={onHelp}
          onDismissResult={() => setDismissResult(true)}
          onNextChapter={onNextChapter}
        />
      )}

      {dismissResult && game.phase === 'finished' && !overlay && (
        <div
          style={{
            position: 'fixed',
            bottom: '84px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 60,
          }}
        >
          <button
            onClick={() => setDismissResult(false)}
            style={{
              padding: '10px 22px',
              fontSize: '13.5px',
              fontWeight: 900,
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              gap: '8px',
              whiteSpace: 'nowrap',
              border: 'none',
              borderRadius: '999px',
              background: 'linear-gradient(180deg, #F59E0B 0%, #D97706 100%)',
              color: '#FFFFFF',
              boxShadow: '0 4px 16px rgba(217, 119, 6, 0.45), 0 1px 3px rgba(0,0,0,0.3)',
              cursor: 'pointer',
              fontFamily: 'var(--font-display)',
              transition: 'transform 0.15s ease',
            }}
            onPointerDown={(e) => {
              e.currentTarget.style.transform = 'scale(0.96)'
            }}
            onPointerUp={(e) => {
              e.currentTarget.style.transform = 'scale(1)'
            }}
          >
            <img
              src={assetUrl('assets/champion-icon.png')}
              alt="Kết quả"
              style={{
                width: '22px',
                height: '22px',
                objectFit: 'contain',
                filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.25))',
              }}
            />
            <span>Xem Kết Quả Ván Chơi</span>
          </button>
        </div>
      )}

      {overlay && (
        <UnifiedManagementSheet
          game={game}
          initialTab={overlay}
          onClose={() => setOverlay(null)}
          onHelp={onHelp}
        />
      )}


      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        isMuted={muted}
        onToggleMute={toggleMute}
        tier={tier}
        proLicense={proLicense}
        onVerifiedProLicense={onVerifiedProLicense}
        onActivatePro={onActivatePro}
        onDeactivatePro={onDeactivatePro}
        onRestart={onRestart}
        onHelp={onHelp}
      />

      {notice && (
        <Modal title="Không thể thực hiện" onClose={() => setNotice('')}>
          <p role="alert">{localizeNarrative(notice)}</p>
        </Modal>
      )}
    </>
  )
}

function createMasterSession() {
  try {
    const session = new MasterSessionManager(window.localStorage)
    session.enforceProductionProGuard(!import.meta.env.DEV)
    return session
  }
  catch { return new MasterSessionManager() }
}

function createInitialAppBootstrap(): {
  masterSession: MasterSessionManager
  initialScreen: 'entrance' | 'chapter-run'
  initialSelectedChapterId: ChapterId | null
  initialCoffeeRun: CoffeeRunState | null
  initialStocksRun: StocksRunState | null
  initialCrisisRun: CrisisRunState | null
  initialGrowthRun: GrowthRunState | null
  usedDevShortcut: boolean
} {
  const masterSession = createMasterSession()
  if (!import.meta.env.DEV) masterSession.requireServerEntitlements()
  // Local-dev-only URL shortcut (?devChapter=2|3|4|5&cash=...&debt=0&pro=1) — stripped in production builds.
  if (import.meta.env.DEV && typeof window !== 'undefined' && typeof window.location?.search === 'string') {
    const params = new URLSearchParams(window.location.search)
    const target = params.get('devChapter')
    if (target === '2' || target === 'chapter-2') {
      const parsedCash = Number(params.get('cash'))
      const parsedDebt = Number(params.get('debt'))
      const cash = Number.isFinite(parsedCash) && parsedCash >= 0 ? Math.round(parsedCash) : 90_000_000
      const debt = Number.isFinite(parsedDebt) && parsedDebt >= 0 ? Math.round(parsedDebt) : 0

      masterSession.markChapterProgress('chapter-1', 'completed', 1)
      masterSession.recordChapterCarryover('chapter-1', cash, debt, 'won')
      if (params.get('pro') === '1') {
        masterSession.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
      }
      masterSession.selectChapter('chapter-2')

      const run = createCoffeeRun('', { startingCash: cash, initialDebt: debt })
      masterSession.saveCheckpoint('chapter-2', run)
      masterSession.markChapterProgress('chapter-2', 'in-progress', 0)

      return {
        masterSession,
        initialScreen: 'chapter-run',
        initialSelectedChapterId: 'chapter-2',
        initialCoffeeRun: run,
        initialStocksRun: null,
        initialCrisisRun: null,
        initialGrowthRun: null,
        usedDevShortcut: true,
      }
    }
    if (target === '3' || target === 'chapter-3') {
      const parsedCash = Number(params.get('cash'))
      const parsedDebt = Number(params.get('debt'))
      const cash = Number.isFinite(parsedCash) && parsedCash >= 0 ? Math.round(parsedCash) : 120_000_000
      const debt = Number.isFinite(parsedDebt) && parsedDebt >= 0 ? Math.round(parsedDebt) : 0

      masterSession.markChapterProgress('chapter-1', 'completed', 1)
      masterSession.markChapterProgress('chapter-2', 'completed', 1)
      masterSession.recordChapterCarryover('chapter-2', cash, debt, 'won')
      if (params.get('pro') === '1') {
        masterSession.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
      }
      masterSession.selectChapter('chapter-3')

      const run = createStocksRun('', { startingCash: cash, initialDebt: debt })
      masterSession.saveCheckpoint('chapter-3', run)
      masterSession.markChapterProgress('chapter-3', 'in-progress', 0)

      return {
        masterSession,
        initialScreen: 'chapter-run',
        initialSelectedChapterId: 'chapter-3',
        initialCoffeeRun: null,
        initialStocksRun: run,
        initialCrisisRun: null,
        initialGrowthRun: null,
        usedDevShortcut: true,
      }
    }
    if (target === '4' || target === 'chapter-4') {
      const parsedCash = Number(params.get('cash'))
      const parsedDebt = Number(params.get('debt'))
      const cash = Number.isFinite(parsedCash) && parsedCash >= 0 ? Math.round(parsedCash) : 185_000_000
      const debt = Number.isFinite(parsedDebt) && parsedDebt >= 0 ? Math.round(parsedDebt) : 20_000_000

      masterSession.markChapterProgress('chapter-1', 'completed', 1)
      masterSession.markChapterProgress('chapter-2', 'completed', 1)
      masterSession.markChapterProgress('chapter-3', 'completed', 1)
      masterSession.recordChapterCarryover('chapter-3', cash, debt, 'won')
      if (params.get('pro') !== '0') {
        masterSession.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
      }
      masterSession.selectChapter('chapter-4')

      const run = createCrisisRun('', { startingCash: cash, initialDebt: debt })
      masterSession.saveCheckpoint('chapter-4', run)
      masterSession.markChapterProgress('chapter-4', 'in-progress', 0)

      return {
        masterSession,
        initialScreen: 'chapter-run',
        initialSelectedChapterId: 'chapter-4',
        initialCoffeeRun: null,
        initialStocksRun: null,
        initialCrisisRun: run,
        initialGrowthRun: null,
        usedDevShortcut: true,
      }
    }
    if (target === '5' || target === 'chapter-5') {
      const parsedCash = Number(params.get('cash'))
      const parsedDebt = Number(params.get('debt'))
      const cash = Number.isFinite(parsedCash) && parsedCash >= 0 ? Math.round(parsedCash) : 260_000_000
      const debt = Number.isFinite(parsedDebt) && parsedDebt >= 0 ? Math.round(parsedDebt) : 20_000_000

      masterSession.markChapterProgress('chapter-1', 'completed', 1)
      masterSession.markChapterProgress('chapter-2', 'completed', 1)
      masterSession.markChapterProgress('chapter-3', 'completed', 1)
      masterSession.markChapterProgress('chapter-4', 'completed', 1)
      masterSession.recordChapterCarryover('chapter-4', cash, debt, 'won')
      if (params.get('pro') !== '0') {
        masterSession.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
      }
      masterSession.selectChapter('chapter-5')

      const run = createGrowthRun('', { startingCash: cash, initialDebt: debt })
      masterSession.saveCheckpoint('chapter-5', run)
      masterSession.markChapterProgress('chapter-5', 'in-progress', 0)

      return {
        masterSession,
        initialScreen: 'chapter-run',
        initialSelectedChapterId: 'chapter-5',
        initialCoffeeRun: null,
        initialStocksRun: null,
        initialCrisisRun: null,
        initialGrowthRun: run,
        usedDevShortcut: true,
      }
    }
  }
  return {
    masterSession,
    initialScreen: 'entrance',
    initialSelectedChapterId: null,
    initialCoffeeRun: null,
    initialStocksRun: null,
    initialCrisisRun: null,
    initialGrowthRun: null,
    usedDevShortcut: false,
  }
}

function CloudSyncAutoPusher({
  revision,
  skipNextPushRef,
}: {
  revision: number
  skipNextPushRef: { current: boolean }
}) {
  const { user, pendingConflict, scheduleCloudPush } = useAuth()
  const prevRevisionRef = useRef(revision)

  useEffect(() => {
    if (revision === prevRevisionRef.current) return
    prevRevisionRef.current = revision
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false
      return
    }
    if (user && !pendingConflict) {
      scheduleCloudPush()
    }
  }, [revision, skipNextPushRef, user, pendingConflict, scheduleCloudPush])

  return null
}

function CloudConflictOverlay() {
  const { pendingConflict, resolveConflict } = useAuth()
  if (!pendingConflict) return null
  return <SaveConflictModal conflict={pendingConflict} onChoose={resolveConflict} />
}

export default function App() {
  const [bootstrap] = useState(createInitialAppBootstrap)
  const masterSession = bootstrap.masterSession
  const [screen, setScreen] = useState<'entrance' | 'map' | 'game' | 'setup' | 'campaign' | 'chapter-intro' | 'chapter-run'>(bootstrap.initialScreen)
  const [session, setSession] = useState<Session | null>(null)
  const [saved, setSaved] = useState(() => loadGameLocally())
  const [selectedChapterId, setSelectedChapterId] = useState<ChapterId | null>(bootstrap.initialSelectedChapterId)
  const [campaignRun, setCampaignRun] = useState<ChapterRunState | null>(null)
  const [coffeeRun, setCoffeeRun] = useState<CoffeeRunState | null>(bootstrap.initialCoffeeRun)
  const [stocksRun, setStocksRun] = useState<StocksRunState | null>(bootstrap.initialStocksRun)
  const [crisisRun, setCrisisRun] = useState<CrisisRunState | null>(bootstrap.initialCrisisRun)
  const [growthRun, setGrowthRun] = useState<GrowthRunState | null>(bootstrap.initialGrowthRun)
  const [campaignRevision, setCampaignRevision] = useState(0)
  const [saveNotice, setSaveNotice] = useState('')
  const [muted, setMuted] = useState(() => sound.isMuted)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [overviewOpen, setOverviewOpen] = useState(false)
  const [pendingRulebookChapterId, setPendingRulebookChapterId] = useState<ChapterId | null>(null)
  const [runRulesOpen, setRunRulesOpen] = useState(false)
  const [runInventoryOpen, setRunInventoryOpen] = useState(false)
  const skipNextAutoPushRef = useRef(false)

  useEffect(() => { preloadGameAssets() }, [])
  useEffect(() => {
    let legacySave: string | null = null
    try { if (saved) legacySave = window.localStorage.getItem(GAME_SAVE_KEY) } catch { /* Continue in memory if storage is blocked. */ }
    migrateLegacyChapterOneSave(masterSession, legacySave)
  }, [masterSession, saved])

  useEffect(() => {
    if (!import.meta.env.DEV || !bootstrap.usedDevShortcut) return
    if (bootstrap.initialCoffeeRun) masterSession.saveCheckpoint('chapter-2', bootstrap.initialCoffeeRun)
    if (bootstrap.initialStocksRun) masterSession.saveCheckpoint('chapter-3', bootstrap.initialStocksRun)
    if (bootstrap.initialCrisisRun) masterSession.saveCheckpoint('chapter-4', bootstrap.initialCrisisRun)
    if (bootstrap.initialGrowthRun) masterSession.saveCheckpoint('chapter-5', bootstrap.initialGrowthRun)
    try { window.history.replaceState({}, '', window.location.pathname) } catch { /* Ignore history restrictions. */ }
  }, [bootstrap.initialCoffeeRun, bootstrap.initialCrisisRun, bootstrap.initialGrowthRun, bootstrap.initialStocksRun, bootstrap.usedDevShortcut, masterSession])

  const refreshCampaign = () => setCampaignRevision(revision => revision + 1)

  const readLocalBundle = useCallback((): CloudSaveBundle => {
    let chapter1Save: string | null
    try {
      chapter1Save = window.localStorage.getItem(GAME_SAVE_KEY)
    } catch {
      chapter1Save = null
    }
    return {
      masterSnapshot: masterSession.getSnapshot(),
      chapter1Save,
    }
  }, [masterSession])

  const applySyncedBundle = useCallback(
    (bundle: CloudSaveBundle, mergedLicense: ProLicenseRecord | null) => {
      const nextSnap = applyMergedLicenseToSnapshot(
        bundle.masterSnapshot,
        mergedLicense,
        !import.meta.env.DEV,
      )
      masterSession.replaceSnapshot(nextSnap)
      try {
        if (typeof bundle.chapter1Save === 'string' && bundle.chapter1Save.trim().length > 0) {
          window.localStorage.setItem(GAME_SAVE_KEY, bundle.chapter1Save)
        } else {
          window.localStorage.removeItem(GAME_SAVE_KEY)
        }
      } catch {
        /* Bỏ qua nếu trình duyệt chặn localStorage */
      }
      setSaved(loadGameLocally())
      const cp2 = nextSnap.chapters['chapter-2']?.checkpoint
      const cp3 = nextSnap.chapters['chapter-3']?.checkpoint
      const cp4 = nextSnap.chapters['chapter-4']?.checkpoint
      const cp5 = nextSnap.chapters['chapter-5']?.checkpoint
      setCoffeeRun(isCoffeeRunState(cp2) ? cp2 : null)
      setStocksRun(isStocksRunState(cp3) ? cp3 : null)
      setCrisisRun(isCrisisRunState(cp4) ? cp4 : null)
      setGrowthRun(isGrowthRunState(cp5) ? cp5 : null)
      skipNextAutoPushRef.current = true
      setCampaignRevision(revision => revision + 1)
    },
    [masterSession],
  )

  const handleCloudLicenseUpdated = useCallback(
    (license: ProLicenseRecord | null) => {
      if (license) masterSession.applyVerifiedProLicense(license)
      else masterSession.clearProLicense()
      skipNextAutoPushRef.current = true
      setCampaignRevision(revision => revision + 1)
    },
    [masterSession],
  )

  useEffect(() => {
    const stored = masterSession.getProLicense()
    if (!stored) return
    let cancelled = false
    void verifyProLicenseApi(stored.token)
      .then((res) => {
        if (cancelled) return
        if (!res.valid) {
          masterSession.clearProLicense()
          setCampaignRevision(revision => revision + 1)
        }
      })
      .catch(() => { /* Giữ nguyên license hợp lệ cục bộ khi mất mạng hoặc chưa kết nối API. */ })
    return () => {
      cancelled = true
    }
  }, [masterSession])

  const handleChapter1Checkpoint = useCallback((game: GameState) => {
    try {
      const checkpoint = window.localStorage.getItem(GAME_SAVE_KEY)
      if (checkpoint) masterSession.saveCheckpoint('chapter-1', checkpoint)
    } catch { /* The current run remains playable without durable storage. */ }
    const completed = game.phase === 'finished' && victory(game).won
    masterSession.markChapterProgress('chapter-1', completed ? 'completed' : 'in-progress', completed ? 1 : Math.min(0.99, Math.max(0, (game.lap - 1) / game.totalLaps)))
    if (game.phase === 'finished') {
      const carry = extractChapterOneCarryover(
        liquidatableFunds(game),
        game.portfolio.debt,
        game.obligations,
        game.pendingPayment?.remaining ?? 0,
      )
      masterSession.recordChapterCarryover('chapter-1', carry.cash, carry.debt, victory(game).won ? 'won' : game.termination ?? 'finished')
    }
    setCampaignRevision(revision => revision + 1)
  }, [masterSession])

  const handleSelectChapter = (chapterId: string) => {
    if (!masterSession.selectChapter(chapterId)) return
    setSelectedChapterId(chapterId as ChapterId)
    if (chapterId === 'chapter-1') setScreen('map')
    else setScreen('chapter-intro')
    refreshCampaign()
  }

  const startCampaignChapter = () => {
    if (!selectedChapterId || selectedChapterId === 'chapter-1') return
    const wallet = masterSession.getWallet()
    setCoffeeRun(null)
    setStocksRun(null)
    setCrisisRun(null)
    setGrowthRun(null)
    setCampaignRun(null)
    if (selectedChapterId === 'chapter-2') {
      const run = createCoffeeRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
      observeChapterStart(webAnalytics, run)
      setCoffeeRun(run)
      masterSession.saveCheckpoint('chapter-2', run)
      masterSession.markChapterProgress('chapter-2', 'in-progress', 0)
      setScreen('chapter-run')
      refreshCampaign()
      return
    }
    if (selectedChapterId === 'chapter-3') {
      const run = createStocksRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
      observeChapterStart(webAnalytics, run)
      setStocksRun(run)
      masterSession.saveCheckpoint('chapter-3', run)
      masterSession.markChapterProgress('chapter-3', 'in-progress', 0)
      setScreen('chapter-run')
      refreshCampaign()
      return
    }
    if (selectedChapterId === 'chapter-4') {
      const run = createCrisisRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
      observeChapterStart(webAnalytics, run)
      setCrisisRun(run)
      masterSession.saveCheckpoint('chapter-4', run)
      masterSession.markChapterProgress('chapter-4', 'in-progress', 0)
      setScreen('chapter-run')
      refreshCampaign()
      return
    }
    if (selectedChapterId === 'chapter-5') {
      const run = createGrowthRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
      observeChapterStart(webAnalytics, run)
      setGrowthRun(run)
      masterSession.saveCheckpoint('chapter-5', run)
      masterSession.markChapterProgress('chapter-5', 'in-progress', 0)
      setScreen('chapter-run')
      refreshCampaign()
      return
    }
    const run = createCampaignRun(selectedChapterId as PlayableChapterId, '', {
      startingCash: wallet.cash,
      initialDebt: wallet.debt,
    })
    observeChapterStart(webAnalytics, run)
    setCampaignRun(run)
    masterSession.saveCheckpoint(run.chapterId, run)
    masterSession.markChapterProgress(run.chapterId, 'in-progress', 0)
    setScreen('chapter-run')
    refreshCampaign()
  }

  const resumeCampaignChapter = () => {
    if (!selectedChapterId || selectedChapterId === 'chapter-1') return
    const checkpoint = masterSession.getCheckpoint<unknown>(selectedChapterId)
    setCoffeeRun(null)
    setStocksRun(null)
    setCrisisRun(null)
    setGrowthRun(null)
    setCampaignRun(null)
    if (selectedChapterId === 'chapter-2') {
      if (!isCoffeeRunState(checkpoint)) return
      setCoffeeRun(checkpoint)
      setScreen('chapter-run')
      return
    }
    if (selectedChapterId === 'chapter-3') {
      if (!isStocksRunState(checkpoint)) return
      setStocksRun(checkpoint)
      setScreen('chapter-run')
      return
    }
    if (selectedChapterId === 'chapter-4') {
      if (!isCrisisRunState(checkpoint)) return
      setCrisisRun(checkpoint)
      setScreen('chapter-run')
      return
    }
    if (selectedChapterId === 'chapter-5') {
      if (!isGrowthRunState(checkpoint)) return
      setGrowthRun(checkpoint)
      setScreen('chapter-run')
      return
    }
    if (!isCampaignRunState(checkpoint, selectedChapterId as PlayableChapterId)) return
    setCampaignRun(checkpoint)
    setScreen('chapter-run')
  }

  const handleCoffeeAction = (action: CoffeeAction) => {
    if (!coffeeRun) return
    const next = reduceCoffeeRun(coffeeRun, action)
    if (next === coffeeRun) return
    observeChapterTransition(webAnalytics, coffeeRun, next)
    setCoffeeRun(next)
    masterSession.saveCheckpoint('chapter-2', next)
    const won = next.phase === 'finished' && next.outcome === 'won'
    masterSession.markChapterProgress('chapter-2', won ? 'completed' : 'in-progress', won ? 1 : Math.min(0.99, next.reports.length / next.totalMonths))
    if (won) masterSession.addLearnedConcepts(['chapter-2:completed'])
    if (next.phase === 'finished') {
      masterSession.recordChapterCarryover('chapter-2', computeCoffeeLiquidationCash(next), next.debt, next.outcome ?? 'failed')
    }
    refreshCampaign()
  }

  const replayCoffeeChapter = () => {
    const wallet = masterSession.getWallet()
    const fresh = createCoffeeRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
    observeChapterStart(webAnalytics, fresh, coffeeRun?.phase === 'finished')
    setCoffeeRun(fresh)
    masterSession.saveCheckpoint('chapter-2', fresh)
    masterSession.markChapterProgress('chapter-2', 'in-progress', 0)
    refreshCampaign()
  }

  const handleStocksAction = (action: StocksAction) => {
    if (!stocksRun) return
    const next = reduceStocksRun(stocksRun, action)
    if (next === stocksRun) return
    observeChapterTransition(webAnalytics, stocksRun, next)
    setStocksRun(next)
    masterSession.saveCheckpoint('chapter-3', next)
    const won = next.phase === 'finished' && next.outcome === 'won'
    masterSession.markChapterProgress('chapter-3', won ? 'completed' : 'in-progress', won ? 1 : Math.min(0.99, next.reports.length / next.totalRounds))
    if (won) masterSession.addLearnedConcepts(['chapter-3:completed'])
    if (next.phase === 'finished') {
      const carryoverCash = computeStocksLiquidationCash(next)
      masterSession.recordChapterCarryover('chapter-3', carryoverCash, next.debt + next.marginDebt, next.outcome ?? 'failed')
    }
    refreshCampaign()
  }

  const replayStocksChapter = () => {
    const wallet = masterSession.getWallet()
    const fresh = createStocksRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
    observeChapterStart(webAnalytics, fresh, stocksRun?.phase === 'finished')
    setStocksRun(fresh)
    masterSession.saveCheckpoint('chapter-3', fresh)
    masterSession.markChapterProgress('chapter-3', 'in-progress', 0)
    refreshCampaign()
  }

  const handleCrisisAction = (action: CrisisAction) => {
    if (!crisisRun) return
    const next = reduceCrisisRun(crisisRun, action)
    if (next === crisisRun) return
    observeChapterTransition(webAnalytics, crisisRun, next)
    setCrisisRun(next)
    masterSession.saveCheckpoint('chapter-4', next)
    const won = next.phase === 'finished' && next.outcome === 'won'
    masterSession.markChapterProgress('chapter-4', won ? 'completed' : 'in-progress', won ? 1 : Math.min(0.99, next.reports.length / next.totalRounds))
    if (won) masterSession.addLearnedConcepts(['chapter-4:completed', 'crisis'])
    if (next.phase === 'finished') {
      masterSession.recordChapterCarryover('chapter-4', computeCrisisLiquidationCash(next), next.debt, next.outcome ?? 'survived')
    }
    refreshCampaign()
  }

  const replayCrisisChapter = () => {
    const wallet = masterSession.getWallet()
    const fresh = createCrisisRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
    observeChapterStart(webAnalytics, fresh, crisisRun?.phase === 'finished')
    setCrisisRun(fresh)
    masterSession.saveCheckpoint('chapter-4', fresh)
    masterSession.markChapterProgress('chapter-4', 'in-progress', 0)
    refreshCampaign()
  }

  const handleGrowthAction = (action: GrowthAction) => {
    if (!growthRun) return
    const next = reduceGrowthRun(growthRun, action)
    if (next === growthRun) return
    observeChapterTransition(webAnalytics, growthRun, next)
    setGrowthRun(next)
    masterSession.saveCheckpoint('chapter-5', next)
    const won = next.phase === 'finished' && next.outcome === 'won'
    masterSession.markChapterProgress('chapter-5', won ? 'completed' : 'in-progress', won ? 1 : Math.min(0.99, next.reports.length / next.totalRounds))
    if (won) masterSession.addLearnedConcepts(['chapter-5:completed', 'fundraising'])
    if (next.phase === 'finished') {
      masterSession.recordChapterCarryover('chapter-5', next.cash, next.debt, next.outcome ?? 'survived')
    }
    refreshCampaign()
  }

  const replayGrowthChapter = () => {
    const wallet = masterSession.getWallet()
    const fresh = createGrowthRun('', { startingCash: wallet.cash, initialDebt: wallet.debt })
    observeChapterStart(webAnalytics, fresh, growthRun?.phase === 'finished')
    setGrowthRun(fresh)
    masterSession.saveCheckpoint('chapter-5', fresh)
    masterSession.markChapterProgress('chapter-5', 'in-progress', 0)
    refreshCampaign()
  }

  const handleCampaignAction = (action: Parameters<typeof reduceCampaignRun>[1]) => {
    if (!campaignRun) return
    const next = reduceCampaignRun(campaignRun, action)
    if (next === campaignRun) return
    observeChapterTransition(webAnalytics, campaignRun, next)
    setCampaignRun(next)
    masterSession.saveCheckpoint(next.chapterId, next)
    const won = next.phase === 'finished' && next.outcome === 'won'
    masterSession.markChapterProgress(next.chapterId, won ? 'completed' : 'in-progress', won ? 1 : Math.min(0.99, next.history.length / next.totalRounds))
    if (won) masterSession.addLearnedConcepts([`${next.chapterId}:completed`])
    if (next.phase === 'finished') {
      masterSession.recordChapterCarryover(next.chapterId, next.cash, next.debt, next.outcome ?? 'survived')
    }
    refreshCampaign()
  }

  const replayCampaignChapter = () => {
    if (!campaignRun) return
    const wallet = masterSession.getWallet()
    const replay = createCampaignRun(campaignRun.chapterId, '', {
      startingCash: wallet.cash,
      initialDebt: wallet.debt,
    })
    observeChapterStart(webAnalytics, replay, campaignRun.phase === 'finished')
    setCampaignRun(replay)
    masterSession.saveCheckpoint(replay.chapterId, replay)
    masterSession.markChapterProgress(replay.chapterId, 'in-progress', 0)
    refreshCampaign()
  }

  const handleVerifiedProLicense = useCallback(
    (license: ProLicenseRecord) => {
      masterSession.applyVerifiedProLicense(license)
      setCampaignRevision(revision => revision + 1)
    },
    [masterSession],
  )

  const openProCheckout = () => {
    setOverviewOpen(false)
    setSettingsOpen(true)
  }

  const activateProDev = import.meta.env.DEV
    ? () => {
        masterSession.applyEntitlementAdapter(new TrialEntitlementAdapter(true))
        refreshCampaign()
      }
    : undefined

  const deactivateProDev = import.meta.env.DEV
    ? () => {
        masterSession.clearProLicense()
        refreshCampaign()
      }
    : undefined

  // Các node 1.1–1.5 là chặng bên trong Chương 1; campaign chapters được quản lý riêng.

  const returnToMap = () => {
    if (session) {
      const latest = session.getSnapshot()
      if (latest.phase === 'finished') {
        window.localStorage.removeItem(GAME_SAVE_KEY)
        setSaved(null)
      } else {
        const persisted = saveGameLocally(latest)
        setSaved(latest)
        setSaveNotice(persisted ? '' : 'Ván mới nhất chỉ còn trong phiên này vì trình duyệt không lưu được.')
      }
    }
    refreshCampaign()
    setScreen('map')
  }

  const handleStartFreshGame = () => {
    const fresh = createMvpMobileGame(undefined, 0, 1)
    saveGameLocally(fresh)
    setSaved(fresh)
    setSession(trackedSession(fresh, webAnalytics, true, session?.getSnapshot().phase === 'finished'))
    masterSession.selectChapter('chapter-1')
    try { masterSession.saveCheckpoint('chapter-1', window.localStorage.getItem(GAME_SAVE_KEY)) } catch { /* The B18 session remains active if storage is unavailable. */ }
    masterSession.markChapterProgress('chapter-1', 'in-progress', 0)
    setScreen('game')
    refreshCampaign()
  }

  const [tutorial] = useState<'first' | null>(() => hasSeenTutorial() ? null : 'first')

  // Quản lý popup Luật chơi theo Chương (Chapter-specific rules)
  const [chapterRulesTab, setChapterRulesTab] = useState<number | null>(null)
  const [guideHelpOpen, setGuideHelpOpen] = useState(false)
  const openHelp = () => {
    if (screen === 'chapter-run' && (campaignRun || coffeeRun || stocksRun || crisisRun || growthRun)) setRunRulesOpen(true)
    else setGuideHelpOpen(true)
  }

  // Chạm Đảo Chương trên Bản Đồ (Chương 1 -> 5)
  const handleSelectMapChapter = (chapterId: ChapterId) => {
    sound.playClick()
    if (!masterSession.selectChapter(chapterId)) return
    setSelectedChapterId(chapterId)

    if (chapterId === 'chapter-1') {
      if (saved && saved.phase !== 'finished') {
        setSession(trackedSession(saved, webAnalytics))
      } else {
        const fresh = createMvpMobileGame(undefined, 0, 1)
        saveGameLocally(fresh)
        setSaved(fresh)
        setSession(trackedSession(fresh, webAnalytics, true))
      }

      if (isAutoShowRulesEnabled()) setChapterRulesTab(0)
      else setScreen('game')
      refreshCampaign()
      return
    }

    setCoffeeRun(null)
    setStocksRun(null)
    setCrisisRun(null)
    setGrowthRun(null)
    setCampaignRun(null)

    if (chapterId === 'chapter-2') {
      const checkpoint = masterSession.getCheckpoint<unknown>('chapter-2')
      if (isCoffeeRunState(checkpoint) && checkpoint.phase !== 'finished') {
        setCoffeeRun(checkpoint)
      } else {
        const wallet = masterSession.getWallet()
        const freshRun = createCoffeeRun('', {
          startingCash: wallet.cash,
          initialDebt: wallet.debt,
        })
        observeChapterStart(webAnalytics, freshRun)
        setCoffeeRun(freshRun)
        masterSession.saveCheckpoint('chapter-2', freshRun)
        masterSession.markChapterProgress('chapter-2', 'in-progress', 0)
      }
      if (isAutoShowRulesEnabled()) setPendingRulebookChapterId('chapter-2')
      else setScreen('chapter-run')
      refreshCampaign()
      return
    }

    if (chapterId === 'chapter-3') {
      const checkpoint = masterSession.getCheckpoint<unknown>('chapter-3')
      if (isStocksRunState(checkpoint) && checkpoint.phase !== 'finished') {
        setStocksRun(checkpoint)
      } else {
        const wallet = masterSession.getWallet()
        const freshRun = createStocksRun('', {
          startingCash: wallet.cash,
          initialDebt: wallet.debt,
        })
        observeChapterStart(webAnalytics, freshRun)
        setStocksRun(freshRun)
        masterSession.saveCheckpoint('chapter-3', freshRun)
        masterSession.markChapterProgress('chapter-3', 'in-progress', 0)
      }
      if (isAutoShowRulesEnabled()) setPendingRulebookChapterId('chapter-3')
      else setScreen('chapter-run')
      refreshCampaign()
      return
    }

    if (chapterId === 'chapter-4') {
      const checkpoint = masterSession.getCheckpoint<unknown>('chapter-4')
      if (isCrisisRunState(checkpoint) && checkpoint.phase !== 'finished') {
        setCrisisRun(checkpoint)
      } else {
        const wallet = masterSession.getWallet()
        const freshRun = createCrisisRun('', {
          startingCash: wallet.cash,
          initialDebt: wallet.debt,
        })
        observeChapterStart(webAnalytics, freshRun)
        setCrisisRun(freshRun)
        masterSession.saveCheckpoint('chapter-4', freshRun)
        masterSession.markChapterProgress('chapter-4', 'in-progress', 0)
      }
      if (isAutoShowRulesEnabled()) setPendingRulebookChapterId('chapter-4')
      else setScreen('chapter-run')
      refreshCampaign()
      return
    }

    if (chapterId === 'chapter-5') {
      const checkpoint = masterSession.getCheckpoint<unknown>('chapter-5')
      if (isGrowthRunState(checkpoint) && checkpoint.phase !== 'finished') {
        setGrowthRun(checkpoint)
      } else {
        const wallet = masterSession.getWallet()
        const freshRun = createGrowthRun('', {
          startingCash: wallet.cash,
          initialDebt: wallet.debt,
        })
        observeChapterStart(webAnalytics, freshRun)
        setGrowthRun(freshRun)
        masterSession.saveCheckpoint('chapter-5', freshRun)
        masterSession.markChapterProgress('chapter-5', 'in-progress', 0)
      }
      if (isAutoShowRulesEnabled()) setPendingRulebookChapterId('chapter-5')
      else setScreen('chapter-run')
      refreshCampaign()
      return
    }

    const playableId = chapterId as PlayableChapterId
    const checkpoint = masterSession.getCheckpoint<unknown>(chapterId)
    if (isCampaignRunState(checkpoint, playableId) && checkpoint.phase !== 'finished') {
      setCampaignRun(checkpoint)
    } else {
      const wallet = masterSession.getWallet()
      const freshRun = createCampaignRun(playableId, '', {
        startingCash: wallet.cash,
        initialDebt: wallet.debt,
      })
      observeChapterStart(webAnalytics, freshRun)
      setCampaignRun(freshRun)
      masterSession.saveCheckpoint(freshRun.chapterId, freshRun)
      masterSession.markChapterProgress(freshRun.chapterId, 'in-progress', 0)
    }

    if (isAutoShowRulesEnabled()) setPendingRulebookChapterId(chapterId)
    else setScreen('chapter-run')
    refreshCampaign()
  }

  const handleCloseChapterRules = () => {
    setChapterRulesTab(null)
    setScreen('game')
  }

  const handleStartFromChapterRulebook = () => {
    setPendingRulebookChapterId(null)
    setScreen('chapter-run')
  }

  const handleToggleSound = () => {
    const next = !sound.isMuted
    sound.isMuted = next
    setMuted(next)
    if (next) sound.stopBgm()
    else { sound.unlockAudio(); sound.startBgm() }
  }

  // Bấm PLAY trên EntranceScreen: Vào thẳng màn hình Bản Đồ
  const handlePlayFromEntrance = () => {
    sound.playClick()
    setScreen('map')
  }

  const chapterViews = masterSession.getChapters()
  const selectedChapter = chapterViews.find(chapter => chapter.id === selectedChapterId)
  const selectedDefinition = CHAPTERS.find(chapter => chapter.id === selectedChapterId)

  const handleProceedToChapter2 = () => {
    if (session) {
      const latest = session.getSnapshot()
      if (latest.phase === 'finished') {
        const carry = extractChapterOneCarryover(
          liquidatableFunds(latest),
          latest.portfolio.debt,
          latest.obligations,
          latest.pendingPayment?.remaining ?? 0,
        )
        masterSession.markChapterProgress('chapter-1', 'completed', 1)
        masterSession.recordChapterCarryover('chapter-1', carry.cash, carry.debt, 'won')
        try { window.localStorage.removeItem(GAME_SAVE_KEY) } catch { /* Ignore storage clear failure. */ }
        setSaved(null)
      }
    }
    setScreen('map')
    handleSelectMapChapter('chapter-2')
  }

  const handleProceedToChapter5 = () => {
    setScreen('map')
    handleSelectMapChapter('chapter-5')
  }

  const activeTier = masterSession.getTier()
  const activeProLicense = masterSession.getProLicense()

  return (
    <AuthProvider
      readLocalBundle={readLocalBundle}
      applySyncedBundle={applySyncedBundle}
      onLicenseUpdated={handleCloudLicenseUpdated}
    >
      <CloudSyncAutoPusher revision={campaignRevision} skipNextPushRef={skipNextAutoPushRef} />
      {screen === 'entrance' ? (
        <MobileContainer>
          <EntranceScreen
            onPlay={handlePlayFromEntrance}
            isMuted={muted}
            onToggleMute={handleToggleSound}
            onRestart={handleStartFreshGame}
            onHelp={openHelp}
            onOpenSettings={() => setSettingsOpen(true)}
          />
          {tutorial === 'first' ? (
            <div style={{ display: 'none' }} aria-label="Hướng dẫn chơi">Hướng dẫn chơi</div>
          ) : (
            <div style={{ display: 'none' }} aria-hidden="true" id="initial-savings" />
          )}
        </MobileContainer>
      ) : screen === 'map' ? (
        <MobileContainer>
          <MapScreen
            onBack={() => setScreen('entrance')}
            onSelectChapter={handleSelectMapChapter}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenOverview={() => setOverviewOpen(true)}
            chapters={chapterViews}
            isMuted={muted}
            onToggleMute={handleToggleSound}
          />
        </MobileContainer>
      ) : screen === 'campaign' ? (
        <MobileContainer>
          <Suspense fallback={null}>
            <CampaignLibrary
              chapters={chapterViews}
              tier={activeTier}
              developerTools={import.meta.env.DEV}
              onBack={() => setScreen('map')}
              onSelect={handleSelectChapter}
              onActivatePro={openProCheckout}
            />
          </Suspense>
        </MobileContainer>
      ) : screen === 'chapter-intro' && selectedChapter ? (
        <MobileContainer>
          <Suspense fallback={null}>
            <ChapterIntro
              chapter={selectedChapter}
              developerTools={import.meta.env.DEV}
              hasCheckpoint={selectedChapter.id === 'chapter-2'
                ? isCoffeeRunState(masterSession.getCheckpoint('chapter-2'))
                : selectedChapter.id === 'chapter-3'
                  ? isStocksRunState(masterSession.getCheckpoint('chapter-3'))
                  : selectedChapter.id === 'chapter-4'
                    ? isCrisisRunState(masterSession.getCheckpoint('chapter-4'))
                    : selectedChapter.id === 'chapter-5'
                      ? isGrowthRunState(masterSession.getCheckpoint('chapter-5'))
                      : isCampaignRunState(masterSession.getCheckpoint(selectedChapter.id), selectedChapter.id as PlayableChapterId)}
              onBack={() => setScreen('map')}
              onStart={startCampaignChapter}
              onResume={resumeCampaignChapter}
            />
          </Suspense>
        </MobileContainer>
      ) : screen === 'chapter-run' && selectedDefinition?.id === 'chapter-2' && coffeeRun ? (
        <Suspense fallback={null}>
          <Chapter2CoffeeScreen
            chapter={selectedDefinition}
            state={coffeeRun}
            aiCompanionExtended={masterSession.getEntitlements().canUseFeature('ai-companion-extended')}
            isMuted={muted}
            onToggleMute={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onDispatch={handleCoffeeAction}
            onBack={() => setScreen('map')}
            onReplay={replayCoffeeChapter}
            onOpenPro={() => setOverviewOpen(true)}
            onOpenInventory={() => setRunInventoryOpen(true)}
            onOpenRules={() => setRunRulesOpen(true)}
          />
        </Suspense>
      ) : screen === 'chapter-run' && selectedDefinition?.id === 'chapter-3' && stocksRun ? (
        <Suspense fallback={null}>
          <Chapter3StocksScreen
            chapter={selectedDefinition}
            state={stocksRun}
            aiCompanionExtended={masterSession.getEntitlements().canUseFeature('ai-companion-extended')}
            isMuted={muted}
            onToggleMute={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onDispatch={handleStocksAction}
            onBack={() => setScreen('map')}
            onReplay={replayStocksChapter}
            onOpenPro={() => setOverviewOpen(true)}
            onOpenInventory={() => setRunInventoryOpen(true)}
            onOpenRules={() => setRunRulesOpen(true)}
          />
        </Suspense>
      ) : screen === 'chapter-run' && selectedDefinition?.id === 'chapter-4' && crisisRun ? (
        <Suspense fallback={null}>
          <Chapter4CrisisScreen
            chapter={selectedDefinition}
            state={crisisRun}
            isMuted={muted}
            onToggleMute={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onDispatch={handleCrisisAction}
            onBack={() => setScreen('map')}
            onReplay={replayCrisisChapter}
            onOpenRules={() => setRunRulesOpen(true)}
            onNextChapter={handleProceedToChapter5}
          />
        </Suspense>
      ) : screen === 'chapter-run' && selectedDefinition?.id === 'chapter-5' && growthRun ? (
        <Suspense fallback={null}>
          <Chapter5GrowthScreen
            chapter={selectedDefinition}
            state={growthRun}
            isMuted={muted}
            onToggleMute={handleToggleSound}
            onOpenSettings={() => setSettingsOpen(true)}
            onDispatch={handleGrowthAction}
            onBack={() => setScreen('map')}
            onReplay={replayGrowthChapter}
            onOpenRules={() => setRunRulesOpen(true)}
          />
        </Suspense>
      ) : screen === 'chapter-run' && campaignRun && selectedDefinition ? (
        <MobileContainer>
          <Suspense fallback={null}>
            <ChapterRunScreen
              chapter={selectedDefinition}
              state={campaignRun}
              detailedReports={masterSession.getEntitlements().canUseFeature('detailed-reports')}
              aiCompanionExtended={masterSession.getEntitlements().canUseFeature('ai-companion-extended')}
              onChoose={decisionId => handleCampaignAction({ type: 'choose', decisionId })}
              onContinue={() => handleCampaignAction({ type: 'continue' })}
              onBack={() => setScreen('map')}
              onReplay={replayCampaignChapter}
              onOpenPro={() => setOverviewOpen(true)}
              onOpenInventory={() => setRunInventoryOpen(true)}
              onOpenRules={() => setRunRulesOpen(true)}
            />
          </Suspense>
        </MobileContainer>
      ) : screen === 'setup' ? (
        <MobileContainer>
          <GameSetup
            onHelp={openHelp}
            saved={saved}
            saveNotice={saveNotice}
            onRestore={s => { setSession(trackedSession(s, webAnalytics)); setScreen('game') }}
            onStart={(seed, savings, term) => { setSession(trackedSession(createMvpMobileGame(seed, savings, term), webAnalytics, true)); setScreen('game') }}
          />
        </MobileContainer>
      ) : (
        session && (
          <GameExperience
            session={session}
            onRestart={handleStartFreshGame}
            onHome={returnToMap}
            onHelp={openHelp}
            helpOpen={guideHelpOpen}
            onCheckpoint={handleChapter1Checkpoint}
            onNextChapter={handleProceedToChapter2}
            tier={activeTier}
            proLicense={activeProLicense}
            onVerifiedProLicense={handleVerifiedProLicense}
            onActivatePro={activateProDev}
            onDeactivatePro={deactivateProDev}
          />
        )
      )}

      {/* Tổng quan trò chơi (Tab 2 nút Tổng quan & xem quyền lợi Pro) */}
      {overviewOpen && (
        <Suspense fallback={null}>
          <GameOverviewModal
            chapters={chapterViews}
            tier={activeTier}
            wallet={masterSession.getWallet()}
            developerTools={import.meta.env.DEV}
            onActivatePro={openProCheckout}
            onClose={() => setOverviewOpen(false)}
          />
        </Suspense>
      )}

      {/* Sổ tay luật chơi riêng Chương 2–5 khi mở từ Đảo Bản Đồ (Tab 3) */}
      {pendingRulebookChapterId && (
        <Suspense fallback={null}>
          <ChapterRulebookModal
            chapterId={pendingRulebookChapterId}
            wallet={masterSession.getWallet()}
            firstTime={true}
            onStartPlay={handleStartFromChapterRulebook}
            onClose={handleStartFromChapterRulebook}
          />
        </Suspense>
      )}

      {/* Sổ tay luật chơi & Túi đồ xuyên suốt trong màn chơi Chương 2–5 */}
      {screen === 'chapter-run' && (campaignRun || coffeeRun || stocksRun || crisisRun || growthRun) && selectedDefinition && runRulesOpen && (
        <Suspense fallback={null}>
          <ChapterRulebookModal
            chapterId={selectedDefinition.id}
            wallet={masterSession.getWallet()}
            firstTime={false}
            onStartPlay={() => setRunRulesOpen(false)}
            onClose={() => setRunRulesOpen(false)}
          />
        </Suspense>
      )}
      {screen === 'chapter-run' && (campaignRun || coffeeRun || stocksRun || crisisRun || growthRun) && runInventoryOpen && (
        <Suspense fallback={null}>
          <CampaignInventorySheet
            chapters={chapterViews}
            wallet={masterSession.getWallet()}
            currentCash={
              coffeeRun && selectedDefinition?.id === 'chapter-2'
                ? coffeeRun.cash
                : stocksRun && selectedDefinition?.id === 'chapter-3'
                  ? stocksRun.cash
                  : crisisRun && selectedDefinition?.id === 'chapter-4'
                    ? crisisRun.cash
                    : growthRun && selectedDefinition?.id === 'chapter-5'
                      ? growthRun.cash
                      : campaignRun?.cash
            }
            currentDebt={
              coffeeRun && selectedDefinition?.id === 'chapter-2'
                ? coffeeRun.debt
                : stocksRun && selectedDefinition?.id === 'chapter-3'
                  ? stocksRun.debt
                  : crisisRun && selectedDefinition?.id === 'chapter-4'
                    ? crisisRun.debt
                    : growthRun && selectedDefinition?.id === 'chapter-5'
                      ? growthRun.debt
                      : campaignRun?.debt
            }
            learnedConcepts={masterSession.getSnapshot().learnedConcepts}
            onClose={() => setRunInventoryOpen(false)}
          />
        </Suspense>
      )}

      {/* Popup Luật chơi Chương 1 kích hoạt khi chạm Đảo Chương 1 trên Bản đồ */}
      {chapterRulesTab !== null && (
        <UnifiedGameGuide
          firstTime={true}
          initialTab={chapterRulesTab}
          onClose={handleCloseChapterRules}
          game={session?.getSnapshot() || saved || undefined}
        />
      )}

      {/* Tra cứu Sổ tay toàn thư từ nút Help */}
      {guideHelpOpen && (
        <UnifiedGameGuide
          firstTime={false}
          onClose={() => setGuideHelpOpen(false)}
          game={session?.getSnapshot() || saved || undefined}
        />
      )}

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        isMuted={muted}
        onToggleMute={handleToggleSound}
        tier={activeTier}
        proLicense={activeProLicense}
        onVerifiedProLicense={handleVerifiedProLicense}
        onActivatePro={activateProDev}
        onDeactivatePro={deactivateProDev}
        onRestart={handleStartFreshGame}
        onHelp={openHelp}
      />
      <CloudConflictOverlay />
    </AuthProvider>
  )
}
