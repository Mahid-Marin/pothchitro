import { getSettings, putSettings } from '../../server/stats.js';
export const onRequestGet = ({ request, env }) => getSettings(request, env);
export const onRequestPut = ({ request, env }) => putSettings(request, env);
