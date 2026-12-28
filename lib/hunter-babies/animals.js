// Client-safe animal roster for Hunter & Babies (matches Party Animal's pool names so PHRASES translates them).
// Eagle (🦅) is the center hunter, so players pick from these 12 cute parent+baby pairs.
export const HUNTER_ANIMALS = [
  { id: 'an-chick', name: 'Chick', emoji: '🐔', babyEmoji: '🐥', color: '#fbbf24' },
  { id: 'an-bunny', name: 'Bunny', emoji: '🐰', babyEmoji: '🐇', color: '#f472b6' },
  { id: 'an-duck', name: 'Duck', emoji: '🦆', babyEmoji: '🐤', color: '#38bdf8' },
  { id: 'an-bear', name: 'Bear', emoji: '🐻', babyEmoji: '🧸', color: '#c084fc' },
  { id: 'an-kitten', name: 'Kitten', emoji: '🐱', babyEmoji: '🐱', color: '#fb923c' },
  { id: 'an-fox', name: 'Fox', emoji: '🦊', babyEmoji: '🦊', color: '#f97316' },
  { id: 'an-penguin', name: 'Penguin', emoji: '🐧', babyEmoji: '🐧', color: '#22d3ee' },
  { id: 'an-lamb', name: 'Lamb', emoji: '🐑', babyEmoji: '🐑', color: '#a3e635' },
  { id: 'an-hamster', name: 'Hamster', emoji: '🐹', babyEmoji: '🐹', color: '#facc15' },
  { id: 'an-lion', name: 'Lion', emoji: '🦁', babyEmoji: '🦁', color: '#f59e0b' },
  { id: 'an-deer', name: 'Deer', emoji: '🦌', babyEmoji: '🦌', color: '#34d399' },
  { id: 'an-wolf', name: 'Wolf', emoji: '🐺', babyEmoji: '🐺', color: '#818cf8' },
];

export const ZONE_PALETTES = [
  { tint: 'rgba(251, 191, 36, 0.11)', border: 'rgba(251, 191, 36, 0.48)', accent: '#fbbf24' }, // warm gold
  { tint: 'rgba(244, 114, 182, 0.11)', border: 'rgba(244, 114, 182, 0.48)', accent: '#f472b6' }, // neon pink
  { tint: 'rgba(56, 189, 248, 0.11)', border: 'rgba(56, 189, 248, 0.48)', accent: '#38bdf8' }, // sky cyan
  { tint: 'rgba(167, 139, 250, 0.12)', border: 'rgba(167, 139, 250, 0.48)', accent: '#a78bfa' }, // soft violet
];

export function animalById(id, fallbackIdx = 0) {
  return HUNTER_ANIMALS.find((a) => a.id === id) || HUNTER_ANIMALS[fallbackIdx % HUNTER_ANIMALS.length];
}
