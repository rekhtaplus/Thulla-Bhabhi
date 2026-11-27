// Game server ka address (Cloudflare Worker), jaise https://thulla-king.NAAM.workers.dev
// Build ke waqt VITE_SERVER_URL se aata hai. Web game agar khud workers.dev pe khule to wahi address.
// Khali ho to sirf offline (bots) mode chalta hai.
const fromPage = typeof location !== 'undefined' && location.hostname.endsWith('.workers.dev') ? location.origin : '';
export const SERVER_URL = import.meta.env.VITE_SERVER_URL || fromPage;
