import { hit } from '../../server/stats.js';
export const onRequestPost = ({ request, env }) => hit(request, env);
