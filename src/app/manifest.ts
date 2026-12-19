import type { MetadataRoute } from 'next';

/** Installable on phones and tablets (PWA). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'خيط · Khayt',
    short_name: 'خيط',
    description: 'نظام لمحلات وورش الخياطة',
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#FBF9F4',
    theme_color: '#FBF9F4',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
