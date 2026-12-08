import { Combat, RUN_SECONDS } from '../core/combat'
import { enemies, fighters } from '../data/cabinet'
import { audio } from '../systems/audio'
import type { Track } from '../systems/audio'

export type Device = 'keyboard' | 'gamepad' | 'touch'
export type Screen = 'title' | 'select' | 'play' | 'defeat' | 'vault'
export type Dialog = 'guide' | 'pause' | null
const SAVE = 'bitrot-brawl.cabinet.v1'
type Save = { best: number; unlocked: boolean; muted: boolean }
function readSave(): Save {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE) ?? '{}') ?? {}
    return {
      best: Number.isSafeInteger(data.best) && data.best > 0 ? data.best : 0,
      unlocked: data.unlocked === true,
      muted: data.muted === true,
    }
  } catch {
    return { best: 0, unlocked: false, muted: false }
  }
}
const saved = readSave()
audio.setMuted(saved.muted)
const tracks: Track[] = ['bitrot-brawl', 'midnight-harbor-brawl', 'bitrot-brawl', 'midnight-harbor-brawl']
const firstHud = {
  score: 0,
  seconds: RUN_SECONDS,
  hp: 100,
  maxHp: 100,
  stage: 0,
  special: 0,
  combo: 0,
  bossHp: 0,
  bossMax: 0,
  bossName: '',
  wave: 0,
  gate: false,
  crossing: false,
  notice: true,
}
type State = Save & {
  screen: Screen
  dialog: Dialog
  selected: number
  device: Device
  hud: typeof firstHud
  reason: string
  ready: boolean
  loadError: string
}
let state: State = {
  ...saved,
  screen: 'title',
  dialog: null,
  selected: 0,
  device: window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard',
  hud: firstHud,
  reason: '',
  ready: false,
  loadError: '',
}
const listeners = new Set<() => void>()
function update(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn())
}
function persist() {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ best: state.best, unlocked: state.unlocked, muted: state.muted }))
  } catch {
    /* Session still works with storage disabled. */
  }
}
let run: Combat | undefined
export const cabinet = {
  read: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
  get run() {
    return run
  },
  device(device: Device) {
    if (state.device !== device) update({ device })
  },
  sound() {
    audio.unlock()
    update({ muted: !state.muted })
    audio.setMuted(state.muted)
    persist()
  },
  select() {
    audio.unlock()
    audio.effect('confirm')
    update({ screen: 'select', dialog: null })
  },
  pick(index: number) {
    const selected = (index + fighters.length) % fighters.length
    if (selected !== state.selected) {
      update({ selected })
      audio.effect('select')
    }
  },
  play() {
    audio.unlock()
    audio.effect('confirm')
    run = new Combat(fighters[state.selected].id)
    audio.setTrack(tracks[0])
    update({ screen: 'play', dialog: null, ready: false, loadError: '', reason: '' })
    this.sync()
  },
  ready() {
    update({ ready: true, loadError: '' })
  },
  failLoad() {
    update({ ready: false, loadError: 'The cabinet could not load its game files.' })
  },
  sync() {
    if (!run) return
    const boss = run.boss
    if (boss) audio.setTrack(boss.kind === 'marcos' ? 'dock-enforcer' : 'black-flag')
    update({
      hud: {
        score: run.score,
        seconds: Math.ceil(run.remaining),
        hp: run.player.hp,
        maxHp: run.player.maxHp,
        stage: run.stage,
        special: Math.ceil(run.specialTime * 10) / 10,
        combo: run.comboTime > 0 ? run.combo : 0,
        bossHp: boss?.hp ?? 0,
        bossMax: boss?.maxHp ?? 0,
        bossName: boss ? enemies[boss.kind].name : '',
        wave: run.wave,
        gate: run.gate,
        crossing: run.crossing,
        notice: run.noticeTime > 0 && !run.crossing,
      },
    })
  },
  stageChanged() {
    if (run) audio.setTrack(tracks[run.stage])
  },
  ended() {
    if (!run || run.outcome === 'playing' || state.screen !== 'play') return
    this.sync()
    const won = run.outcome === 'won'
    audio.effect(won ? 'win' : 'lose')
    audio.setTrack(won ? 'city-restored' : 'insert-coin')
    update({
      screen: won ? 'vault' : 'defeat',
      dialog: null,
      reason: run.reason,
      best: Math.max(state.best, run.score),
      unlocked: state.unlocked || won,
    })
    persist()
  },
  retry() {
    if (!run) return this.play()
    run.retry()
    audio.hold(false)
    audio.effect('confirm')
    this.stageChanged()
    update({ screen: 'play', dialog: null, ready: false, loadError: '' })
    this.sync()
  },
  title() {
    run = undefined
    audio.hold(false)
    audio.setTrack('insert-coin')
    update({ screen: 'title', dialog: null, hud: firstHud, loadError: '' })
  },
  vault() {
    if (state.unlocked) {
      audio.setTrack('city-restored')
      update({ screen: 'vault', dialog: null })
    }
  },
  dialog(dialog: Dialog) {
    if (state.dialog === dialog) return
    update({ dialog })
    if (state.screen === 'play') audio.hold(dialog !== null)
    audio.effect('select')
  },
}
