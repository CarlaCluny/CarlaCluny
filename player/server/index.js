import { log, logError } from './log.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as qqMusic from './qq.js';
import { withChksz } from './chksz.js';
import { createApp } from './app.js';

const qq = withChksz(qqMusic, (process.env.CHKSZ_KEY || '').trim());
const port = Number(process.env.PORT) || 8080;
const dataDir = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');
try {
  createApp({ qq, password: process.env.PLAYER_PASSWORD, dataDir }).listen(port, () => log('播放器已启动，端口 ' + port));
} catch (e) {
  logError(e.message);
  process.exit(1);
}
