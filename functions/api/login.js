import { login } from '../../server/stats.js';
export const onRequestPost = ({ request, env }) => login(request, env);
