// 检测这台服务器能不能用 QQ 音乐：npm run check 周杰伦
import { log, logError } from './log.js';
import * as qq from './qq.js';

const words = process.argv.slice(2);
if (!words.length) words.push('周杰伦', '林俊杰', '纯音乐');
let found = 0, links = 0, played = 0;
const out = [];
for (const w of words) {
  try {
    const list = await qq.search(w);
    found += list.length;
    out.push(`搜索「${w}」：找到 ${list.length} 首`);
    for (const s of list.slice(0, 5)) {
      try {
        const url = await qq.playUrl(s.mid, s.media, '');
        links++;
        const r = await fetch(url, { headers: { Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(12000) });
        const ok = r.ok && !/text|json/.test(r.headers.get('content-type') || '');
        await r.body?.cancel();
        if (ok) played++;
        out.push(`  ${s.name}：${ok ? '可以播放' : '链接打不开，状态 ' + r.status}`);
      } catch (e) { out.push(`  ${s.name}：${e.message}`); }
    }
  } catch (e) { out.push(`「${w}」：${e.message}`); }
}
log('\n' + out.join('\n'));
log('\n结果：' + (played ? `可用，${played} 首不登录就能播放`
  : links ? '拿到了链接但打不开，可能限制了地区'
  : found ? '能搜索，但不登录放不了，请在播放器里扫码登录后再试'
  : '搜索不到，这台服务器可能连不上 QQ 音乐'));
process.exit(0);
