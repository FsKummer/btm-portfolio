import { Combat, RUN_SECONDS, type Hero, type Controls } from '../core/combat'
import { GameLink, type LinkError } from '../online/link'
import { inviteCode, type Lineup, type Message } from '../online/protocol'
import { maxTicks, Recording, validName, type Tag } from '../ranking/board'
import { playerId, remember, submit } from '../ranking/client'
import { FightSync } from '../online/sync'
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
export type Dialog =
  | 'guide'
  | 'pause'
  | 'language'
  | 'controls'
  | 'team'
  | 'online'
  | 'ranking'
  | 'submit'
  | null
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
type Lobby = {
  invite?: string
  url?: string
  error?: LinkError
  connecting?: boolean
}
type Online = {
  seat: Seat
  previousDifficulty: Difficulty
  ready: boolean
  peerReady: boolean
  peerLoaded: boolean
  paused: boolean
  peerPaused: boolean
  stalled: boolean
}
type State = Save & {
  ranking?: 'idle' | 'waiting' | 'posting' | 'posted' | 'limit' | 'invalid' | 'offline' | 'left' | 'long'
  teammate?: Tag
  lobby?: Lobby
  online?: Online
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
    const preferred = state.online?.seat === 1 ? state.online.previousDifficulty : difficulty
    localStorage.setItem(
      SAVE,
      JSON.stringify({ best, unlocked, muted, difficulty: preferred, language, bindings, partnerBindings }),
    )
    return true
  } catch {
    return false
  }
}
let run: Combat | undefined
let link: GameLink | undefined
let sync: FightSync | undefined
let recording = new Recording()

function onlinePatch(patch: Partial<Online>) {
  if (state.online) update({ online: { ...state.online, ...patch } })
}

function lineup(): Lineup {
  return { selected: state.selected, partner: state.partner, difficulty: state.difficulty }
}

function clearInvite() {
  if (location.hash.startsWith('#join=')) history.replaceState(null, '', location.pathname + location.search)
}

function connected(seat: Seat, players: Lineup) {
  clearInvite()
  const online = {
    seat,
    previousDifficulty: state.difficulty,
    ready: false,
    peerReady: false,
    peerLoaded: false,
    paused: false,
    peerPaused: false,
    stalled: false,
  }
  update({ online, lobby: undefined, selecting: seat, ...players })
  cabinet.intro()
}

function startWhenReady() {
  const online = state.online
  if (online?.seat !== 0 || !online.ready || !online.peerReady || state.screen !== 'select') return
  link?.send({ type: 'start', ...lineup() })
  cabinet.play()
}

function receive(message: Message) {
  const { online, screen } = state
  if (!online) {
    if (state.lobby?.invite && message.type === 'welcome') {
      const { selected, partner, difficulty } = message
      connected(1, { selected, partner, difficulty })
    }
    return
  }
  const guest = online.seat === 1
  // The intro can finish at different times in each language. Accept picks while
  // watching it, but only the host can commit a lineup or start a new round.
  if (screen === 'intro' || screen === 'select') {
    if (message.type === 'pick') {
      update(guest ? { selected: message.fighter } : { partner: message.fighter })
      onlinePatch({ peerReady: false })
    } else if (guest && message.type === 'difficulty') {
      update({ difficulty: message.level })
      onlinePatch({ peerReady: false })
    } else if (message.type === 'ready') {
      onlinePatch({ peerReady: message.value })
      startWhenReady()
    } else if (guest && screen === 'select' && message.type === 'start') {
      const { selected, partner, difficulty } = message
      update({ selected, partner, difficulty })
      cabinet.play()
    }
  } else if (screen === 'defeat' && guest && message.type === 'retry') {
    cabinet.retry()
  } else if (screen === 'defeat' || screen === 'rescue' || screen === 'vault') {
    if (!guest && message.type === 'tag' && !state.teammate) {
      update({ teammate: { id: message.player.id, name: message.player.name } })
    }
    if (guest && message.type === 'ranked' && state.ranking === 'waiting') {
      update({ ranking: 'posted', dialog: state.dialog === 'submit' ? 'ranking' : state.dialog })
    }
  } else if (screen === 'play' && run && sync) {
    if (message.type === 'loaded') onlinePatch({ peerLoaded: true })
    else if (message.type === 'pause') {
      onlinePatch({ peerPaused: message.value })
      if (message.value && !state.dialog) cabinet.dialog('pause', true)
      if (!message.value && !online.paused && state.dialog === 'pause') cabinet.dialog(null, true)
    } else if (!guest && message.type === 'input' && !state.dialog) {
      sync.input(message.move)
    } else if (guest && message.type === 'ticks' && state.ready && online.peerLoaded) {
      // Consume even the last in-flight steps when 2P pauses before the host.
      sync.replay(run, message.frames)
      if (run.outcome !== 'playing') cabinet.ended()
    }
  }
}

function beginFight() {
  sync = new FightSync()
  if (state.online) {
    onlinePatch({ ready: false, peerReady: false, peerLoaded: false, paused: false, peerPaused: false })
  }
  update({
    screen: 'play',
    dialog: null,
    ready: false,
    loadError: false,
    ranking: undefined,
    teammate: undefined,
  })
  cabinet.sync()
}

function closeLink() {
  link?.close()
  link = undefined
  sync = undefined
  clearInvite()
}

export const cabinet = {
  invitation() {
    if (state.screen !== 'title' || state.dialog || !location.hash.startsWith('#join=')) return
    const invite = inviteCode(location.hash)
    update({ lobby: invite ? { invite } : { error: 'invalid' }, dialog: 'online' })
  },
  connect(invite?: string) {
    audio.unlock()
    audio.effect('select')
    link?.close()
    update({ lobby: { connecting: true, invite }, dialog: 'online' })
    link = new GameLink({
      listening: (url) => update({ lobby: { url } }),
      connected: () => {
        const players = { ...lineup(), partner: (state.selected + 1) % fighters.length }
        link?.send({ type: 'welcome', ...players })
        connected(0, players)
      },
      message: receive,
      lag: (stalled) => {
        onlinePatch({ stalled })
        if (stalled && state.screen === 'play' && !state.dialog) cabinet.dialog('pause')
      },
      failed: (error) => {
        if (state.screen === 'rescue' || state.screen === 'vault') {
          if (!state.teammate && state.ranking !== 'posted') update({ ranking: 'left' })
          return
        }
        cabinet.title()
        update({ lobby: { error, invite }, dialog: 'online' })
      },
    })
    void link.open(invite)
  },
  toggleReady() {
    if (!state.online || state.screen !== 'select') return
    const value = !state.online.ready
    onlinePatch({ ready: value })
    link?.send({ type: 'ready', value })
    audio.effect('select')
    startWhenReady()
  },
  step(seconds: number, sample: () => Controls, partner: () => Controls) {
    if (!sync || !run || !state.ready || (state.online && !state.online.peerLoaded)) return
    if (!state.online?.seat) {
      // Local play and the verifier use the same fixed ticks as the online host.
      const frames = sync.host(run, seconds, sample, state.team ? partner : undefined)
      recording.add(frames)
      if (state.online && frames.length) link?.send({ type: 'ticks', frames })
    } else {
      const move = sync.guest(sample())
      if (move !== undefined) link?.send({ type: 'input', move })
    }
  },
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
    if (!padLayout && state.online && state.device === 'gamepad' && state.screen === 'play' && !state.dialog)
      this.dialog('pause')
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
    if (state.dialog === 'online') {
      closeLink()
      update({ lobby: undefined })
      this.dialog(null)
    } else if (state.dialog === 'team') {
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
    if (state.online && seat !== state.online.seat) return
    const selected = (index + fighters.length) % fighters.length
    if (selected !== (seat ? state.partner : state.selected)) {
      onlinePatch({ ready: false })
      link?.send({ type: 'pick', fighter: selected })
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
    if (state.screen !== 'select' || state.difficulty === difficulty || state.online?.seat === 1) return
    onlinePatch({ ready: false })
    link?.send({ type: 'difficulty', level: difficulty })
    update({ difficulty })
    audio.effect('select')
    persist()
  },
  play() {
    if (state.team?.includes(null)) return this.setup()
    audio.unlock()
    audio.effect('confirm')
    recording = new Recording()
    run = new Combat(
      fighters[state.selected].id,
      state.difficulty,
      state.team || state.online ? fighters[state.partner].id : undefined,
    )
    audio.setTrack(tracks[0])
    beginFight()
  },
  ready() {
    update({ ready: true, loadError: false })
    link?.send({ type: 'loaded' })
  },
  failLoad() {
    update({ ready: false, loadError: true })
    link?.close()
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
    if (state.dialog) audio.hold(false)
    audio.effect(won ? 'win' : 'lose')
    audio.setTrack(won ? 'city-restored' : 'insert-coin')
    update({
      screen: won ? 'rescue' : 'defeat',
      ranking: recording.ticks > maxTicks ? 'long' : 'idle',
      dialog: null,
      best: Math.max(state.best, run.score),
      unlocked: state.unlocked || won,
    })
    persist()
  },
  async publish(names: string[]) {
    if (
      !run ||
      run.outcome === 'playing' ||
      !run.score ||
      !['idle', 'limit', 'offline'].includes(state.ranking ?? '') ||
      names.length !== (state.team ? 2 : 1) ||
      !names.every(validName)
    )
      return
    const coop = run.players.length === 2
    const player = { id: playerId(coop ? 'coop' : 'solo'), name: names[0] }
    remember(names)
    if (state.online?.seat === 1) {
      link?.send({ type: 'tag', player })
      update({ ranking: 'waiting' })
      return
    }
    const players = [player]
    if (coop) {
      const other = state.team ? { id: playerId('partner'), name: names[1] } : state.teammate
      if (!other) return
      players.push(other)
    }
    const current = recording
    const ticks = recording.ticks
    update({ ranking: 'posting' })
    const result = await submit({
      players,
      heroes: run.players.map((h) => h.fighter.id),
      difficulty: run.difficulty,
      score: run.score,
      won: run.outcome === 'won',
      tape: recording.tape,
    })
    if (current !== recording || ticks !== recording.ticks || state.ranking !== 'posting') return
    const show = result === 'posted' && state.dialog === 'submit'
    if (result === 'posted' && state.online) link?.send({ type: 'ranked' })
    update({ ranking: result, dialog: show ? 'ranking' : state.dialog })
  },
  retry() {
    if (state.team?.includes(null)) return this.setup()
    if (!run) return this.play()
    if (state.online?.seat === 0) link?.send({ type: 'retry' })
    if (!run.remaining) return this.play()
    run.retry()
    audio.hold(false)
    audio.effect('confirm')
    this.stageChanged()
    beginFight()
  },
  title() {
    closeLink()
    run = undefined
    recording = new Recording()
    audio.hold(false)
    audio.setTrack('insert-coin')
    update({
      screen: 'title',
      ranking: undefined,
      teammate: undefined,
      difficulty: state.online?.seat === 1 ? state.online.previousDifficulty : state.difficulty,
      lobby: undefined,
      online: undefined,
      selecting: 0,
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
  dialog(dialog: Dialog, remote = false) {
    // Opening settings while locked in must not let the other player start
    // the fight with this browser still editing a binding.
    if (state.online?.ready && state.screen === 'select' && dialog) this.toggleReady()
    if (state.online && state.screen === 'play') {
      if (state.online.stalled && !dialog) return
      if (!remote && state.online.paused !== !!dialog) {
        onlinePatch({ paused: !!dialog })
        link?.send({ type: 'pause', value: !!dialog })
      }
      if (!dialog && state.online.peerPaused) dialog = 'pause'
      sync = new FightSync()
    }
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
