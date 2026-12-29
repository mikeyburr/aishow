export default function manifest() {
  return { name: 'Morning Edition AI', short_name: 'Morning Ed.', start_url: '/', display: 'standalone',
    background_color: '#17202e', theme_color: '#17202e',
    icons: [192, 512].map(s => ({ src: `/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any' })) };
}
