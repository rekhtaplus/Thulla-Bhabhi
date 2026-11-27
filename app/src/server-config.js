// Game server ka address (Cloudflare Worker). Build ke waqt VITE_SERVER_URL de kar badal sakte hain.
export const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://thulla-king.rekhtaplus.workers.dev';
