import type { Game, Phase } from './game'
import { BOSS_CLEAR_REPAIR } from './constants'
import { machineSynergy } from './machines'
import { synergyList } from './upgrades'
import { SettingsStore, type GameSettings } from './settings'

export interface UIHandlers {
  onStart: () => void
  onPick: (id: string) => void
  onResume: () => void
  onRestart: () => void
  onTogglePause: () => void
  onToggleMute: () => void
  onNudge: () => void
  /** Fired whenever the settings screen writes a new value. */
  onSettingsChange?: (settings: GameSettings) => void
  /** Plays the short chime that previews the current volume. */
  onTestSound?: () => void
}

/** Overlay screens that can be opened on top of the title or pause screen. */
type Panel = 'none' | 'settings' | 'guide'

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing element #${id}`)
  return node as T
}

function fmt(n: number): string {
  return n.toLocaleString('ko-KR')
}

function fmtTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export class UI {
  private handlers: UIHandlers
  private settings: SettingsStore
  private hud = el<HTMLDivElement>('hud')
  private overlay = el<HTMLDivElement>('overlay')
  private wave = el<HTMLElement>('hud-wave')
  private kills = el<HTMLElement>('hud-kills')
  private score = el<HTMLElement>('hud-score')
  private combo_ = el<HTMLElement>('hud-combo')
  private balls = el<HTMLElement>('hud-balls')
  private gateBar = el<HTMLDivElement>('hud-gate-fill')
  private gateText = el<HTMLElement>('hud-gate-text')
  private gateWrap = el<HTMLDivElement>('hud-gate-fill').parentElement?.parentElement as HTMLElement
  private synergy = el<HTMLElement>('hud-synergy')
  private nudgeBtn = el<HTMLButtonElement>('btn-nudge')
  private nudgeState = el<HTMLElement>('nudge-state')
  private pauseBtn = el<HTMLButtonElement>('btn-pause')
  private muteBtn = el<HTMLButtonElement>('btn-mute')
  private tools = el<HTMLDivElement>('hud-tools')
  private toastEl = el<HTMLDivElement>('hud-toast')

  private overlayKey = ''
  private lastSynergyKey = ''
  private toastTimer = 0

  /** Which extra screen sits on the overlay (settings / guide), if any. */
  private panel: Panel = 'none'
  /** Phase the panel was opened from, so closing it returns to that screen. */
  private panelFrom: Phase = 'title'
  /** Last phase seen in `sync`; the overlay handlers act on this, not a stale copy. */
  private phase: Phase = 'title'
  /** Set while the volume slider writes to the store, so its row is not rebuilt. */
  private suppressRepaint = false

  constructor(handlers: UIHandlers, settings: SettingsStore = new SettingsStore()) {
    this.handlers = handlers
    this.settings = settings
    // A change made outside the panel (the ♪ button, the `M` key) repaints it,
    // so the switches never disagree with the engine that just changed.
    settings.subscribe(() => {
      if (this.suppressRepaint) return
      if (this.panel === 'settings') this.overlayKey = ''
    })
    // The top tool rail sits over the board: keep every tap on it out of the
    // canvas' flipper handlers.
    this.tools.addEventListener('pointerdown', (e) => e.stopPropagation())
    this.tools.addEventListener('click', (e) => e.stopPropagation())
    this.pauseBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.handlers.onTogglePause()
    })
    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      this.handlers.onToggleMute()
    })
    this.nudgeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.handlers.onNudge()
    })
    this.overlay.addEventListener('click', (e) => this.onOverlayClick(e))
    // The volume slider reports continuously while dragged: update the store
    // and the % label in place (a full re-render would drop the drag).
    this.overlay.addEventListener('input', (e) => {
      const target = e.target as HTMLElement
      if (target.id !== 'set-volume') return
      const volume = Number((target as HTMLInputElement).value)
      this.suppressRepaint = true
      const next = this.settings.patch({ volume })
      this.suppressRepaint = false
      const label = this.overlay.querySelector<HTMLElement>('#set-volume-val')
      if (label) label.textContent = `${next.volume}%`
      this.handlers.onSettingsChange?.(next)
    })
    // Release the slider: a short chime at the level just chosen.
    this.overlay.addEventListener('change', (e) => {
      if ((e.target as HTMLElement).id === 'set-volume') this.handlers.onTestSound?.()
    })
  }

  /** True while the settings or guide panel covers the table. */
  get panelOpen(): boolean {
    return this.panel !== 'none'
  }

  setMuted(muted: boolean): void {
    this.muteBtn.classList.toggle('is-off', muted)
    this.muteBtn.setAttribute('aria-label', muted ? '효과음 켜기' : '효과음 끄기')
    this.muteBtn.setAttribute('aria-pressed', String(muted))
  }

  toast(text: string, ms = 1300): void {
    this.toastEl.textContent = text
    this.toastEl.classList.add('is-on')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-on')
    }, ms)
  }

  sync(game: Game): void {
    const world = game.world
    const playing = game.phase === 'playing' || game.phase === 'paused' || game.phase === 'upgrade'
    this.phase = game.phase
    this.hud.classList.toggle('is-hidden', !playing)

    this.renderOverlay(game)

    this.wave.textContent = String(Math.max(1, game.wave))
    this.kills.textContent = fmt(world.kills)
    this.score.textContent = fmt(world.score)

    const ratio = Math.max(0, world.gateRatio)
    this.gateBar.style.width = `${(ratio * 100).toFixed(1)}%`
    this.gateText.textContent = `${Math.ceil(world.gate.hp)} / ${world.gate.maxHp}`
    this.gateWrap.classList.toggle('is-low', ratio <= 0.5 && ratio > 0.25)
    this.gateWrap.classList.toggle('is-critical', ratio <= 0.25)

    if (world.combo > 1) {
      this.combo_.textContent = `x${world.combo} COMBO`
      this.combo_.classList.add('is-on')
    } else {
      this.combo_.classList.remove('is-on')
    }

    const active = world.activeBalls
    this.balls.textContent = active > 0 ? '●'.repeat(Math.min(active, 6)) : '○'

    const syn = synergyList(game.state)
    const machines = machineSynergy(world.machines)
    const key = [
      ...machines.map((m) => `${m.id}:${m.level}`),
      ...syn.map((s) => `${s.id}:${s.stacks}`),
    ].join('|')
    if (key !== this.lastSynergyKey) {
      this.lastSynergyKey = key
      const tags = [
        ...machines.map(
          (m) =>
            `<span class="tag tag-machine${m.level >= 3 ? ' is-max' : ''}">${m.icon} ${m.title} Lv.${m.level}</span>`,
        ),
        ...syn.map(
          (s) =>
            `<span class="tag">${s.icon} ${s.title}${s.stacks > 1 ? ` ×${s.stacks}` : ''}</span>`,
        ),
      ]
      this.synergy.innerHTML = tags.slice(0, 8).join('')
    }

    const cooling = world.nudgeCd > 0
    this.nudgeBtn.classList.toggle('is-cool', cooling || game.phase !== 'playing')
    this.nudgeState.textContent = cooling ? `${world.nudgeCd.toFixed(1)}s` : 'READY'
  }

  /** Closes a settings/guide panel. Returns true when something was closed. */
  closePanel(): boolean {
    if (this.panel === 'none') return false
    this.panel = 'none'
    this.overlayKey = ''
    return true
  }

  // ------------------------------------------------------------- overlay ----

  private hideOverlay(): void {
    this.overlay.classList.remove('is-on')
    this.overlay.innerHTML = ''
    this.overlayKey = ''
  }

  private onOverlayClick(e: MouseEvent): void {
    const target = e.target as HTMLElement
    const action = target.closest<HTMLElement>('[data-action]')
    if (!action || !this.overlay.contains(action)) return
    switch (action.dataset.action) {
      case 'start':
        this.closePanel()
        this.handlers.onStart()
        break
      case 'resume':
        this.closePanel()
        this.handlers.onResume()
        break
      case 'restart':
        this.closePanel()
        this.handlers.onRestart()
        break
      case 'pick': {
        const id = action.dataset.id
        if (id) this.handlers.onPick(id)
        break
      }
      case 'settings':
        this.openPanel('settings')
        break
      case 'guide':
        this.openPanel('guide')
        break
      case 'close-panel':
        this.closePanel()
        break
      case 'toggle-sfx':
        this.patchSetting({ sfxOn: action.getAttribute('aria-checked') !== 'true' })
        break
      case 'toggle-shake':
        this.patchSetting({ shake: action.getAttribute('aria-checked') !== 'true' })
        break
      case 'toggle-popups':
        this.patchSetting({ popups: action.getAttribute('aria-checked') !== 'true' })
        break
      case 'reset-settings':
        this.commitSettings(this.settings.reset())
        this.toast('설정을 기본값으로 되돌렸어요', 1200)
        break
      case 'test-sound':
        this.handlers.onTestSound?.()
        break
      default:
        break
    }
  }

  private openPanel(panel: Panel): void {
    if (this.phase === 'playing' || this.phase === 'upgrade') return
    this.panel = panel
    this.panelFrom = this.phase
    this.overlayKey = ''
  }

  private patchSetting(patch: Partial<GameSettings>): void {
    this.commitSettings(this.settings.patch(patch))
  }

  private commitSettings(next: GameSettings): void {
    this.handlers.onSettingsChange?.(next)
    // Repaint the panel so the switches and the % readout match the store.
    this.overlayKey = ''
  }

  private renderOverlay(game: Game): void {
    // The draft and live play take the whole overlay: a panel left open when
    // the next wave starts closes itself here.
    if (game.phase === 'playing' || game.phase === 'upgrade') this.panel = 'none'

    const phaseKey =
      game.phase === 'upgrade'
        ? `upgrade:${game.wave}:${game.offers.map((o) => o.id).join(',')}`
        : game.phase
    const key = this.panel === 'none' ? phaseKey : `panel:${this.panel}:${this.panelFrom}`
    if (key === this.overlayKey) return
    this.overlayKey = key

    if (game.phase === 'playing') {
      this.hideOverlay()
      return
    }

    this.overlay.classList.add('is-on')
    if (this.panel === 'settings') this.overlay.innerHTML = this.settingsMarkup()
    else if (this.panel === 'guide') this.overlay.innerHTML = this.guideMarkup()
    else if (game.phase === 'title') this.overlay.innerHTML = this.titleMarkup(game)
    else if (game.phase === 'upgrade') this.overlay.innerHTML = this.upgradeMarkup(game)
    else if (game.phase === 'paused') this.overlay.innerHTML = this.pauseMarkup(game)
    else this.overlay.innerHTML = this.gameOverMarkup(game)
  }

  // -------------------------------------------------------------- screens ---

  private titleMarkup(game: Game): string {
    const hasRecord = game.bestScore > 0 || game.bestWave > 0
    const recordBody = hasRecord
      ? `<div class="record-grid">
            <div class="record-cell">
              <span class="record-k">최고 점수</span>
              <b class="record-v gold">${fmt(game.bestScore)}</b>
            </div>
            <div class="record-cell">
              <span class="record-k">최고 도달</span>
              <b class="record-v">WAVE ${game.bestWave}</b>
            </div>
          </div>`
      : `<div class="record-empty">아직 기록이 없습니다 · 첫 판을 시작해 보세요</div>`
    return `
      <div class="screen screen-title">
        <div class="title-badges">
          <span class="badge badge-hot">ARCADE</span>
          <span class="badge">1 BALL</span>
          <span class="badge">보스 / 5웨이브</span>
        </div>
        <div class="logo">
          <div class="logo-kicker">PINBALL × SURVIVORS × DEFENSE</div>
          <h1 class="logo-word"><span class="logo-ball">BALL</span><span class="logo-wark">WARK</span></h1>
          <div class="logo-sub"><i></i>PINBALL SIEGE<i></i></div>
        </div>
        <div class="record-card">
          <div class="record-ribbon">HIGH SCORE</div>
          ${recordBody}
        </div>
        <button class="btn btn-start" type="button" data-action="start">
          <span class="btn-play" aria-hidden="true">▶</span>게임 시작
        </button>
        <div class="title-links">
          <button class="btn link" type="button" data-action="guide">조작법 & 적군</button>
          <button class="btn link" type="button" data-action="settings">설정</button>
        </div>
        <div class="title-foot">좌/우 터치 = 플리퍼 · 상단 NUDGE · P = 일시정지</div>
      </div>
    `
  }

  private settingsMarkup(): string {
    const s = this.settings.values
    return `
      <div class="screen screen-panel screen-settings">
        <span class="eyebrow">OPTIONS</span>
        <h2 class="panel-title">설정</h2>
        <p class="panel-note">바꾼 값은 이 기기에 바로 저장됩니다.</p>
        <div class="settings">
          <div class="setting">
            <span class="setting-ico ico-sfx" aria-hidden="true"></span>
            <span class="setting-body">
              <span class="setting-name">효과음</span>
              <span class="setting-desc">핀볼 · 몬스터 · 성문 효과음</span>
            </span>
            ${this.switchMarkup('toggle-sfx', s.sfxOn)}
          </div>
          <div class="setting setting-volume">
            <span class="setting-ico ico-vol" aria-hidden="true"></span>
            <span class="setting-body">
              <span class="setting-name">효과음 볼륨</span>
              <span class="setting-range">
                <input
                  class="volume-range"
                  id="set-volume"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value="${s.volume}"
                  aria-label="효과음 볼륨"
                />
                <b class="volume-val" id="set-volume-val">${s.volume}%</b>
              </span>
            </span>
            <button class="btn tiny" type="button" data-action="test-sound">테스트</button>
          </div>
          <div class="setting">
            <span class="setting-ico ico-shake" aria-hidden="true"></span>
            <span class="setting-body">
              <span class="setting-name">화면 흔들림</span>
              <span class="setting-desc">강타 · 보스 격파 · 성문 피격 연출</span>
            </span>
            ${this.switchMarkup('toggle-shake', s.shake)}
          </div>
          <div class="setting">
            <span class="setting-ico ico-pop" aria-hidden="true"></span>
            <span class="setting-body">
              <span class="setting-name">콤보/피해 팝업</span>
              <span class="setting-desc">점수 · 피해 숫자 표시</span>
            </span>
            ${this.switchMarkup('toggle-popups', s.popups)}
          </div>
        </div>
        <div class="panel-actions">
          <button class="btn small ghost" type="button" data-action="reset-settings">기본값으로</button>
          <button class="btn small" type="button" data-action="close-panel">닫기</button>
        </div>
      </div>
    `
  }

  private switchMarkup(action: string, on: boolean): string {
    return `
      <button
        class="switch${on ? ' is-on' : ''}"
        type="button"
        role="switch"
        data-action="${action}"
        aria-checked="${on}"
        aria-label="${action === 'toggle-sfx' ? '효과음' : action === 'toggle-shake' ? '화면 흔들림' : '콤보와 피해 팝업'} 켜기/끄기"
      >
        <span class="switch-txt">${on ? 'ON' : 'OFF'}</span>
        <span class="switch-track"><span class="switch-knob"></span></span>
      </button>
    `
  }

  private guideMarkup(): string {
    return `
      <div class="screen screen-panel screen-guide">
        <span class="eyebrow">HOW TO PLAY</span>
        <h2 class="panel-title">조작법 & 가이드</h2>
        <section class="guide-block">
          <h3>조작</h3>
          <div class="keys">
            <div><kbd>A · Z · ←</kbd><span>왼쪽 플리퍼</span></div>
            <div><kbd>D · / · →</kbd><span>오른쪽 플리퍼</span></div>
            <div><kbd>SPACE</kbd><span>테이블 흔들기 (Nudge)</span></div>
            <div><kbd>터치</kbd><span>화면 좌/우 = 플리퍼 · 상단 NUDGE</span></div>
            <div><kbd>P · ESC</kbd><span>일시정지 / 설정 닫기</span></div>
          </div>
        </section>
        <section class="guide-block">
          <h3>적군</h3>
          <ul class="guide-list">
            <li><i class="dot dot-goblin"></i><b>고블린</b><span>가장 흔한 기본 병력</span></li>
            <li><i class="dot dot-scout"></i><b>정찰병</b><span>체력은 낮지만 빠르게 달린다</span></li>
            <li><i class="dot dot-orc"></i><b>오크 브루트</b><span>3웨이브부터 · 느리고 단단한 벽</span></li>
            <li><i class="dot dot-warrior"></i><b>고블린 전사</b><span>2웨이브부터 · 단단한 물량형</span></li>
            <li><i class="dot dot-wizard"></i><b>고블린 위자드</b><span>3웨이브부터 · 주변 적을 가속</span></li>
            <li><i class="dot dot-knight"></i><b>언데드 기사</b><span>4웨이브부터 · 밀치기 저항 50%</span></li>
            <li><i class="dot dot-boss"></i><b>브루트 킹</b><span>5웨이브마다 · 격파 시 성문 회복</span></li>
          </ul>
        </section>
        <section class="guide-block">
          <h3>기믹</h3>
          <ul class="guide-facts">
            <li><b>관통 처치</b> 한 방에 처치하면 공이 반동 없이 그대로 뚫고 지나간다</li>
            <li><b>화살</b> 플리퍼·벽면 화살은 스킬을 획득했을 때만, 공이 튕겨 나간 각도 그대로 논타겟 직진</li>
            <li><b>석궁 포탑</b> 설치하면 공과 상관없이 가장 가까운 적을 자동 조준해 사격</li>
            <li><b>드레인 무피해</b> 공이 빠져도 성문은 안전, 잠시 뒤 재발사</li>
            <li><b>업그레이드</b> 웨이브 클리어마다 카드 3장 중 1장 선택</li>
            <li><b>머신</b> 범퍼 · 번개 · 화염 · 가속 · 석궁이 필드에서 자동 지원</li>
            <li><b>보스 보상</b> 보스 격파 시 성문 +${BOSS_CLEAR_REPAIR}</li>
          </ul>
        </section>
        <button class="btn small" type="button" data-action="close-panel">닫기</button>
      </div>
    `
  }

  private upgradeMarkup(game: Game): string {
    const cards = game.offers
      .map((card) => {
        const stacks = game.state.stacks[card.id] ?? 0
        return `
          <button class="card" type="button" data-action="pick" data-id="${card.id}">
            <span class="card-icon">${card.icon}</span>
            <span class="card-body">
              <span class="card-title">${card.title}</span>
              <span class="card-desc">${card.desc}</span>
            </span>
            ${stacks > 0 && card.stackLabel !== false ? `<span class="card-stack">Lv.${stacks + 1}</span>` : ''}
          </button>
        `
      })
      .join('')
    return `
      <div class="screen screen-panel screen-draft">
        <span class="eyebrow">WAVE ${game.wave} CLEAR</span>
        <h2 class="panel-title">업그레이드 선택</h2>
        <p class="panel-note">카드 한 장으로 다음 웨이브를 준비하세요.</p>
        <div class="cards">${cards}</div>
      </div>
    `
  }

  private pauseMarkup(game: Game): string {
    const world = game.world
    const ratio = Math.max(0, Math.min(1, world.gateRatio))
    const machines = machineSynergy(world.machines)
    const synergies = synergyList(game.state)
    const tags = [
      ...machines.map(
        (m) => `<span class="tag tag-machine${m.level >= 3 ? ' is-max' : ''}">${m.icon} ${m.title} Lv.${m.level}</span>`,
      ),
      ...synergies.map((s) => `<span class="tag">${s.icon} ${s.title}${s.stacks > 1 ? ` ×${s.stacks}` : ''}</span>`),
    ]
    const loadout = tags.length
      ? tags.slice(0, 8).join('')
      : '<span class="loadout-empty">아직 강화 없음 — 웨이브를 클리어해 카드를 고르세요</span>'
    return `
      <div class="screen screen-panel screen-pause">
        <span class="eyebrow">PAUSED</span>
        <h2 class="panel-title">일시정지</h2>
        <div class="run-strip">
          <div class="run-cell">
            <span class="run-k">WAVE</span>
            <b class="run-v">${Math.max(1, game.wave)}</b>
          </div>
          <div class="run-cell">
            <span class="run-k">SCORE</span>
            <b class="run-v gold">${fmt(world.score)}</b>
          </div>
          <div class="run-cell run-cell-gate">
            <span class="run-k">성문</span>
            <b class="run-v">${Math.ceil(world.gate.hp)}<small> / ${world.gate.maxHp}</small></b>
            <div class="mini-bar"><i style="width:${(ratio * 100).toFixed(0)}%"></i></div>
          </div>
        </div>
        <div class="loadout">
          <div class="loadout-k">보유 시너지 · 머신</div>
          <div class="loadout-tags">${loadout}</div>
        </div>
        <div class="panel-actions">
          <button class="btn" type="button" data-action="resume">계속하기</button>
          <button class="btn small ghost" type="button" data-action="settings">설정</button>
          <button class="btn small ghost" type="button" data-action="restart">처음부터</button>
        </div>
      </div>
    `
  }

  private gameOverMarkup(game: Game): string {
    const s = game.summary
    const best = Math.max(game.bestScore, s.score)
    const newBest = game.recordRun
    return `
      <div class="screen screen-panel screen-over">
        <span class="eyebrow eyebrow-red">GATE FALLEN</span>
        <h2 class="panel-title">성문이 함락되었다</h2>
        <p class="panel-note">웨이브 ${s.wave}에서 무너졌다. 다시 도전해 보자.</p>
        <div class="stats">
          <div class="stat"><div class="stat-k">도달 웨이브</div><div class="stat-v">${s.wave}</div></div>
          <div class="stat"><div class="stat-k">점수</div><div class="stat-v gold">${fmt(s.score)}</div></div>
          <div class="stat"><div class="stat-k">처치</div><div class="stat-v">${fmt(s.kills)}</div></div>
          <div class="stat"><div class="stat-k">생존 시간</div><div class="stat-v">${fmtTime(s.time)}</div></div>
        </div>
        <div class="record-line${newBest ? ' is-new' : ''}">
          <span class="record-line-k">${newBest ? 'NEW RECORD' : 'BEST'}</span>
          <span class="record-line-v">${fmt(best)}점 · WAVE ${Math.max(game.bestWave, s.wave)}</span>
        </div>
        <div class="panel-actions">
          <button class="btn" type="button" data-action="restart">다시 도전</button>
          <button class="btn small ghost" type="button" data-action="settings">설정</button>
        </div>
      </div>
    `
  }
}
