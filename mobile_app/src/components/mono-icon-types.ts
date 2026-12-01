export const MONO_ICON_NAMES = [
  'chapter', 'personal-finance', 'startup', 'operations', 'market-shock',
  'growth', 'cash', 'report', 'lock', 'sparkle', 'arrow', 'back', 'check',
  'coffee', 'box', 'star', 'bank', 'megaphone',
] as const

export type MonoIconName = (typeof MONO_ICON_NAMES)[number]
