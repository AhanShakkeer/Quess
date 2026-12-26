export const THEMES = [
  { id: 'purple', name: 'Purple Gaming', desc: 'Dark background with glowing purple effects', swatch: ['#0b0814', '#a855f7'] },
  { id: 'orange', name: 'Orange Gaming', desc: 'Black background with glowing orange effects', swatch: ['#050505', '#ff7a18'] },
  { id: 'wallpaper', name: 'Chess Wallpaper', desc: 'A moody chess scene behind glass panels', swatch: ['#0b1622', '#e0b35a'] },
  { id: 'black', name: 'Black', desc: 'Clean, elegant black', swatch: ['#0a0a0a', '#f4f4f5'] },
  { id: 'white', name: 'White', desc: 'Clean, elegant white', swatch: ['#f6f7f9', '#6d28d9'] },
] as const;

export const BOARD_PRESETS: { id: string; name: string; light: string; dark: string }[] = [
  { id: 'quess', name: 'QUESS Violet', light: '#e9e4f5', dark: '#8b74c9' },
  { id: 'ember', name: 'Ember', light: '#f4e3cf', dark: '#c76b2b' },
  { id: 'classic', name: 'Classic Wood', light: '#f0d9b5', dark: '#b58863' },
  { id: 'green', name: 'Tournament Green', light: '#eeeed2', dark: '#769656' },
  { id: 'blue', name: 'Ocean', light: '#dee3e6', dark: '#8ca2ad' },
  { id: 'slate', name: 'Slate', light: '#c9ced6', dark: '#4b5563' },
  { id: 'rose', name: 'Rose', light: '#f6e1e6', dark: '#c0627a' },
  { id: 'night', name: 'Midnight', light: '#7f8ca3', dark: '#2e3a52' },
];

export interface UserSettings {
  theme: string;
  boardPreset: string;
  boardLight: string;
  boardDark: string;
  showCoords: boolean;
  sound: boolean;
  chatEnabled: boolean;
  autoQueen: boolean;
  highlightMoves: boolean;
  animationMs: number;
}

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'purple', boardPreset: 'quess', boardLight: '#e9e4f5', boardDark: '#8b74c9',
  showCoords: true, sound: true, chatEnabled: true, autoQueen: false, highlightMoves: true, animationMs: 200,
};

export function applyTheme(theme: string) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  const colors: Record<string, string> = { purple: '#0b0814', orange: '#050505', wallpaper: '#0b1622', black: '#0a0a0a', white: '#f6f7f9' };
  meta?.setAttribute('content', colors[theme] || '#0b0814');
}
