import { Combat, RUN_SECONDS, type Hero } from '../core/combat'
import { fighters } from '../data/cabinet'
import { difficulties } from '../data/difficulty'
import type { Difficulty } from '../data/difficulty'
import type { Equipment, Pickup } from '../data/items'
import { languages } from '../i18n'
import type { Language } from '../i18n'
import { audio } from '../systems/audio'
import type { Track } from '../systems/audio'
import { defaults, restoreBindings, type Bindings } from '../systems/bindings'
import {
  initialTeam,
  assign,
  reconnect,
  type Seat,
  type Port,
  type Team,
  type Controller,
} from '../systems/team'
import { padLabels, type PadLayout } from '../systems/gamepad'

export type Device = 'keyboard' | 'gamepad' | 'touch'
export type Screen = 'title' | 'intro' | 'select' | 'play' | 'defeat' | 'rescue' | 'vault'
export type Dialog = 'guide' | 'pause' | 'language' | 'controls' | 'team' | null
const SAVE = 'bitrot-brawl.cabinet.v1'
type Save = {
  best: number
  unlocked: boolean
  muted: boolean
  difficulty: Difficulty
  language: Language
  bindings: Bindings
  partnerBindings: Bindings
}
function readSave(): Save {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE) ?? '{}') ?? {}
    return {
      best: Number.isSafeInteger(data.best) && data.best > 0 ? data.best : 0,
      unlocked: data.unlocked === true,
      muted: data.muted === true,
      language: languages.includes(data.language) ? data.language : 'en',
      difficulty: difficulties.includes(data.difficulty) ? data.difficulty : 'normal',
      bindings: restoreBindings(data.bindings),
      partnerBindings: restoreBindings(data.partnerBindings),
    }
  } catch {
    return {
      best: 0,
      unlocked: false,
      muted: false,
      difficulty: 'normal',
      language: 'en',
      bindings: defaults,
      partnerBindings: defaults,
    }
  }
}
const saved = readSave()
const defaultDevice: Device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard'
audio.setMuted(saved.muted)
audio.language = saved.language
const tracks: Track[] = ['bitrot-brawl', 'midnight-harbor-brawl', 'bitrot-brawl', 'midnight-harbor-brawl']
function heroHud(h: Hero) {
  return {
    hp: h.player.hp,
    maxHp: h.player.maxHp,
    special: Math.ceil(h.specialTime * 10) / 10,
    combo: h.comboTime > 0 ? h.combo : 0,
    weapon: h.weapon,
    pickup: h.nearbyItem?.content,
  }
}

const firstHud = {
  score: 0,
  seconds: RUN_SECONDS,
  hp: 100,
  maxHp: 100,
  stage: 0,
  special: 0,
  combo: 0,
  weapon: undefined as Equipment | undefined,
  pickup: undefined as Pickup | undefined,
  bossHp: 0,
  bossMax: 0,
  boss: undefined as 'captain' | 'marcos' | undefined,
  braced: false,
  wave: 0,
  gate: false,
  crossing: false,
  notice: true,
}
type State = Save & {
  screen: Screen
  dialog: Dialog
  editorDevice: 'keyboard' | 'gamepad'
  returnTo: Dialog
  selected: number
  selecting: Seat
  partner: number
  team: Team | null
  autoAssign: boolean
  controllers: Controller[]
  editorSeat: Seat
  partnerHud?: ReturnType<typeof heroHud>
  device: Device
  padLayout: PadLayout | null
  hud: typeof firstHud
  ready: boolean
  loadError: boolean
}
let state: State = {
  ...saved,
  screen: 'title',
  dialog: null,
  editorDevice: 'keyboard',
  returnTo: null,
  selected: 0,
  selecting: 0,
  partner: 1,
  team: null,
  autoAssign: true,
  controllers: [],
  editorSeat: 0,
  device: defaultDevice,
  padLayout: null,
  hud: firstHud,
  ready: false,
  loadError: false,
}
const listeners = new Set<() => void>()
function update(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn())
}
function persist() {
  try {
    const { best, unlocked, muted, difficulty, language, bindings, partnerBindings } = state
    localStorage.setItem(
      SAVE,
      JSON.stringify({ best, unlocked, muted, difficulty, language, bindings, partnerBindings }),
    )
    return true
  } catch {
    return false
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
  controller(padLayout: PadLayout | null) {
    if (state.padLayout === padLayout) return
    let device = state.device
    if (!state.padLayout && padLayout) device = 'gamepad'
    if (!padLayout && device === 'gamepad') device = defaultDevice
    update({ padLayout, device })
  },
  connected(controllers: Controller[]) {
    // Gamepads can appear one at a time as the players press their first buttons.
    // Only adjust the default pairing until somebody chooses a device or edits controls.
    const team =
      state.team &&
      (state.screen === 'title' && state.autoAssign
        ? initialTeam(controllers)
        : reconnect(state.team, controllers))
    const lostPad = state.team?.some(
      (port) => typeof port === 'number' && !controllers.some((p) => p.index === port),
    )
    update({ controllers, team })
    if (lostPad && state.screen === 'play' && !state.dialog) this.dialog('pause')
  },
  setup() {
    if (!state.team)
      update({
        team: initialTeam(state.controllers),
        autoAssign: true,
        selecting: 0,
        partner: (state.selected + 1) % fighters.length,
      })
    this.dialog('team')
  },
  setPort(seat: Seat, port: Port) {
    if (!state.team) return
    update({ team: assign(state.team, seat, port), autoAssign: false })
    audio.effect('select')
  },
  editSeat(editorSeat: Seat) {
    update({ editorSeat })
  },
  customize(device: Device, editorSeat: Seat = 0) {
    const editorDevice = device === 'touch' ? (state.padLayout ? 'gamepad' : 'keyboard') : device
    update({ editorDevice, editorSeat, returnTo: state.dialog, autoAssign: false })
    this.dialog('controls')
  },
  closeDialog() {
    if (state.dialog === 'team') {
      if (state.screen === 'title') update({ team: null })
      this.dialog(state.screen === 'play' ? 'pause' : null)
    } else this.dialog(state.dialog === 'controls' ? state.returnTo : null)
  },
  setBindings(bindings: Bindings, seat: Seat = 0) {
    if (seat === 1) {
      update({ partnerBindings: bindings })
      return persist()
    }
    const pad = state.padLayout
    update({
      bindings,
      padLayout: pad && { ...pad, ...padLabels(pad.buttons, bindings[pad.profile]) },
    })
    return persist()
  },
  sound() {
    audio.unlock()
    update({ muted: !state.muted })
    audio.setMuted(state.muted)
    persist()
  },
  intro() {
    if (state.team?.includes(null)) return
    audio.unlock()
    audio.effect('confirm')
    update({ screen: 'intro', dialog: null })
  },
  finishStory() {
    if (state.screen === 'intro') update({ screen: 'select' })
    else if (state.screen === 'rescue') this.vault()
  },
  selectSeat(selecting: Seat) {
    update({ selecting })
  },
  pick(index: number, seat: Seat = 0) {
    const selected = (index + fighters.length) % fighters.length
    if (selected !== (seat ? state.partner : state.selected)) {
      update(seat ? { partner: selected } : { selected })
      audio.effect('select')
    }
  },
  setLanguage(language: Language) {
    if (language === state.language) return
    audio.language = language
    update({ language })
    persist()
  },
  setDifficulty(difficulty: Difficulty) {
    if (state.screen !== 'select' || state.difficulty === difficulty) return
    update({ difficulty })
    audio.effect('select')
    persist()
  },
  play() {
    if (state.team?.includes(null)) return this.setup()
    audio.unlock()
    audio.effect('confirm')
    run = new Combat(
      fighters[state.selected].id,
      state.difficulty,
      state.team ? fighters[state.partner].id : undefined,
    )
    audio.setTrack(tracks[0])
    update({ screen: 'play', dialog: null, ready: false, loadError: false })
    this.sync()
  },
  ready() {
    update({ ready: true, loadError: false })
  },
  failLoad() {
    update({ ready: false, loadError: true })
  },
  sync() {
    if (!run) return
    const boss = run.boss
    if (boss) audio.setTrack(boss.kind === 'marcos' ? 'dock-enforcer' : 'black-flag')
    update({
      partnerHud: run.players[1] && heroHud(run.players[1]),
      hud: {
        ...heroHud(run.players[0]),
        score: run.score,
        seconds: Math.ceil(run.remaining),
        stage: run.stage,
        bossHp: boss?.hp ?? 0,
        bossMax: boss?.maxHp ?? 0,
        boss: boss?.kind === 'captain' || boss?.kind === 'marcos' ? boss.kind : undefined,
        braced: !!boss?.braced && !boss.down,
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
      screen: won ? 'rescue' : 'defeat',
      dialog: null,
      best: Math.max(state.best, run.score),
      unlocked: state.unlocked || won,
    })
    persist()
  },
  retry() {
    if (state.team?.includes(null)) return this.setup()
    if (!run) return this.play()
    run.retry()
    audio.hold(false)
    audio.effect('confirm')
    this.stageChanged()
    update({ screen: 'play', dialog: null, ready: false, loadError: false })
    this.sync()
  },
  title() {
    run = undefined
    audio.hold(false)
    audio.setTrack('insert-coin')
    update({
      screen: 'title',
      dialog: null,
      hud: firstHud,
      team: null,
      autoAssign: true,
      partnerHud: undefined,
      loadError: false,
    })
  },
  vault() {
    if (state.unlocked) {
      audio.setTrack('city-restored')
      update({ screen: 'vault', dialog: null })
    }
  },
  dialog(dialog: Dialog) {
    if (state.screen === 'play' && !dialog && state.team?.includes(null)) dialog = 'pause'
    if (state.dialog === dialog) return
    const hold =
      state.screen === 'play' ||
      state.screen === 'intro' ||
      state.screen === 'rescue' ||
      dialog === 'language' ||
      state.dialog === 'language'
    update({ dialog })
    if (hold) audio.hold(dialog !== null)
    audio.effect('select')
  },
}
