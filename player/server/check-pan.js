// 检测夸克网盘：node server/check-pan.js [歌名]
import { log } from './log.js';
import { createPan } from './pan.js';

const pan = createPan({ url: process.env.OPENLIST_URL || 'http://openlist:5244', password: process.env.OPENLIST_PASSWORD || '', dataDir: process.env.DATA_DIR || './data' });
try {
  const st = await pan.state();
  log(`网盘${st.quark === 'ok' ? '已连接' : '没有连接'}，扫描到 ${st.count} 首歌`);
  const word = process.argv.slice(2).join(' ') || '.';
  const list = pan.search(word).songs.slice(0, 4);
  if (!list.length) log('没有找到歌，请先在曲库里点「重新扫描」');
  for (const p of list) {
    const name = p.split('/').pop();
    try { log(`${name}：${(await pan.why(p)).note.replace('，但浏览器没放出来', '')}`); } catch (e) { log(`${name}：${e.message}`); }
  }
} catch (e) { log(e.message); }
process.exit(0);
