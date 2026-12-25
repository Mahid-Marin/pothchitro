import { stats } from '../../server/stats.js';
export const onRequestGet = ({ request, env }) => stats(request, env);
