export default function manifest() {
  return {
    name: 'Party Animal',
    short_name: 'Party Animal',
    description: 'Party games for 2 to 16 players on one phone.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0b0614',
    theme_color: '#0b0614',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  };
}
