const icons = [
  'cabinet',
  'speaker',
  'mute',
  'expand',
  'keyboard',
  'gamepad',
  'touch',
  'trophy',
  'skull',
  'play',
  'help',
  'stick',
  'bolt',
  'pause',
  'clock',
  'file',
  'mail',
  'arrow',
  'close',
] as const
type IconName = (typeof icons)[number]
export function Icon({ name }: { name: IconName }) {
  const position = (icons.indexOf(name) / (icons.length - 1)) * 100 + '% center'
  return (
    <span
      aria-hidden="true"
      className="pixel-icon"
      style={{ maskPosition: position, WebkitMaskPosition: position }}
    />
  )
}
