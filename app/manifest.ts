import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CRM Unopar',
    short_name: 'CRM Unopar',
    description: 'CRM de captação, WhatsApp e IA para matrículas UNOPAR',
    start_url: '/boards',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0ea5e9',
    icons: [
      {
        src: '/icons/unopar-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/unopar-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
