import type { Game } from './game'
import { machineSynergy } from './machines'
import { synergyList } from './upgrades'

export interface UIHandlers {
  onStart: () => void
  onPick: (id: string) => void
  onResume: () => void
  onRestart: () => void
  onTogglePause: () => void
  onToggleMute: () => void
  onNudge: () => void
}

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

  constructor(handlers: UIHandlers) {
    this.handlers = handlers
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
    this.overlay.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      const action = target.closest<HTMLElement>('[data-action]')
      if (!action) return
      const kind = action.dataset.action
      if (kind === 'start') this.handlers.onStart()
      else if (kind === 'resume') this.handlers.onResume()
      else if (kind === 'restart') this.handlers.onRestart()
      else if (kind === 'pick') {
        const id = action.dataset.id
        if (id) this.handlers.onPick(id)
      }
    })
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

  private hideOverlay(): void {
    this.overlay.classList.remove('is-on')
    this.overlay.innerHTML = ''
    this.overlayKey = ''
  }

  private renderOverlay(game: Game): void {
    const key =
      game.phase === 'upgrade'
        ? `upgrade:${game.wave}:${game.offers.map((o) => o.id).join(',')}`
        : game.phase
    if (key === this.overlayKey) return
    this.overlayKey = key

    if (game.phase === 'playing') {
      this.hideOverlay()
      return
    }

    this.overlay.classList.add('is-on')
    if (game.phase === 'title') this.overlay.innerHTML = this.titleMarkup(game)
    else if (game.phase === 'upgrade') this.overlay.innerHTML = this.upgradeMarkup(game)
    else if (game.phase === 'paused') this.overlay.innerHTML = this.pauseMarkup(game)
    else this.overlay.innerHTML = this.gameOverMarkup(game)
  }

  private titleMarkup(game: Game): string {
    const best = game.bestScore > 0 ? `<p class="subtitle">최고 점수 ${fmt(game.bestScore)}</p>` : ''
    return `
      <div class="screen">
        <span class="eyebrow">PINBALL × SURVIVORS × DEFENSE</span>
        <h1>BALLWARK<br />PINBALL SIEGE</h1>
        <p class="subtitle">
          공 하나로 성문을 지켜라.<br />
          밀려오는 몬스터를 튕겨 없애고, 웨이브마다 장비를 강화한다.
        </p>
        <div class="keys">
          <div><kbd>A · Z · ←</kbd><span>왼쪽 플리퍼</span></div>
          <div><kbd>D · / · →</kbd><span>오른쪽 플리퍼</span></div>
          <div><kbd>SPACE</kbd><span>테이블 흔들기 (Nudge, 쿨타임)</span></div>
          <div><kbd>터치</kbd><span>화면 좌/우 = 플리퍼, 상단 NUDGE 버튼</span></div>
        </div>
        ${best}
        <button class="btn" type="button" data-action="start">게임 시작</button>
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
      <div class="screen">
        <span class="eyebrow">WAVE ${game.wave} CLEAR</span>
        <h2>업그레이드 선택</h2>
        <p class="subtitle">한 장을 골라 다음 웨이브를 준비하세요.</p>
        <div class="cards">${cards}</div>
      </div>
    `
  }

  private pauseMarkup(game: Game): string {
    return `
      <div class="screen">
        <span class="eyebrow">PAUSED</span>
        <h2>일시정지</h2>
        <p class="subtitle">웨이브 ${game.wave} · 점수 ${fmt(game.world.score)}</p>
        <button class="btn" type="button" data-action="resume">계속하기</button>
        <br />
        <button class="btn ghost" type="button" data-action="restart">처음부터</button>
      </div>
    `
  }

  private gameOverMarkup(game: Game): string {
    const s = game.summary
    const best = Math.max(game.bestScore, s.score)
    return `
      <div class="screen">
        <span class="eyebrow">GATE FALLEN</span>
        <h2>성문이 함락되었다</h2>
        <p class="subtitle">웨이브 ${s.wave}에서 무너졌다. 다시 도전해 보자.</p>
        <div class="stats">
          <div class="stat"><div class="stat-k">도달 웨이브</div><div class="stat-v">${s.wave}</div></div>
          <div class="stat"><div class="stat-k">점수</div><div class="stat-v gold">${fmt(s.score)}</div></div>
          <div class="stat"><div class="stat-k">처치</div><div class="stat-v">${fmt(s.kills)}</div></div>
          <div class="stat"><div class="stat-k">생존 시간</div><div class="stat-v">${fmtTime(s.time)}</div></div>
        </div>
        <p class="subtitle">최고 점수 ${fmt(best)}</p>
        <button class="btn" type="button" data-action="restart">다시 도전</button>
      </div>
    `
  }
}
