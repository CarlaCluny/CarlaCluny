// 解析 LRC 歌词，去掉制作人员信息，并按竖排版面分页。
// 冒号前面全是职务用语才算制作信息，所以「男：」「她说：」这类歌词不会被误删。
const ROLES = /[二三四五六]重[奏唱]|独奏|伴奏|作词|作曲|填词|谱曲|编曲|改编|原唱|原曲|原词|演唱|歌手|主唱|伴唱|合唱团?|和声|和音|人声|配唱|音乐|歌曲|专辑|制作|执行|监制|监棚|统筹|协力|策划|企划|出品|发行|宣传|推广|营销|封面|设计|海报|录音|混音|混缩|母带|缩混|后期|处理|剪辑|编辑|工程|助理|音频|音响|乐队|乐团|乐器|弦乐|管乐|铜管|木管|打击乐|编写|编排|指挥|首席|演奏|吉他|贝斯|低音|键盘|钢琴|合成器|小提琴|中提琴|大提琴|提琴|古筝|琵琶|二胡|笛子|长笛|竹笛|萨克斯|小号|长号|圆号|口琴|竖琴|架子鼓|爵士鼓|套鼓|鼓组|鼓手|鼓|程序|编程|电|木|古典|版权|公司|厂牌|联合|总|第[一二]|原创|所有|管理|单位|机构|工作|棚|词|曲|唱|师|人|室|者|组|团|员|的|\b(?:lyrics?|lyricist|music|compos(?:ed|er)|written|words|arrang(?:ed|er|ement)|produc(?:ed|er|tion)|executive|vocals?|backing|background|harmony|record(?:ed|ing)|mix(?:ed|ing)?|master(?:ed|ing)|engineers?|studios?|guitars?|acoustic|electric|bass|drums?|piano|keyboards?|strings?|synth(?:esizer)?|programm(?:ed|ing)|violin|viola|cello|percussion|assistant|director|edit(?:ed|ing|or)?|publish(?:ed|er|ing)|copyright|op|sp|isrc|label|and|at|by)\b/gi;
export function isCredit(text) {
  if (/未经.{0,12}(许可|授权)|不得(翻唱|使用|转载)|著作权.{0,6}(所有|归)|^[℗©]/.test(text)) return true;
  const label = /^([^:：]{1,40})[:：]/.exec(text)?.[1];
  if (!label || !/[\u4e00-\u9fff]{2}|[a-z]{2}|^\s*[词曲鼓]/i.test(label)) return false;
  return !label.replace(ROLES, '').replace(/[\s/&＆、,，.·+()（）\-]/g, '');
}
function lyricsOnly(lines) {
  const keep = lines.filter((l) => !isCredit(l.text));
  // 开头的「歌名 - 歌手」：紧跟着制作信息时一起去掉。
  if (lines.length > 1 && keep[0] === lines[0] && / [-–—] /.test(lines[0].text) && isCredit(lines[1].text)) keep.shift();
  return keep;
}
export function parseLrc(src) {
  const lines = [], plain = [];
  const offset = Number(/\[offset:\s*([+-]?\d+)/i.exec(src)?.[1] || 0) / 1000;
  for (const raw of String(src || '').split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
    if (!text || text === '//') continue;
    if (!times.length) { if (!/^\s*\[/.test(raw)) plain.push(text); continue; }
    for (const [, m, s, f] of times) lines.push({ t: Math.max(0, +m * 60 + +s + (f ? +`0.${f}` : 0) - offset), text });
  }
  if (lines.length) return { timed: true, lines: lyricsOnly(lines.sort((a, b) => a.t - b.t)) };
  return { timed: false, lines: lyricsOnly(plain.map((text) => ({ t: 0, text }))) };
}
export const width = (s) => [...s].reduce((n, c) => n + (c.codePointAt(0) < 0x2e80 ? 0.55 : 1), 0);
// 每页最多 cols 列，每列最多 cap 个字；长句会占两列以上。
export function paginate(lines, cols, cap) {
  const pages = [];
  let page = [], used = 0;
  lines.forEach((l, i) => {
    const need = Math.min(cols, Math.ceil(width(l.text) / cap) || 1);
    if (page.length && used + need > cols) { pages.push(page); page = []; used = 0; }
    page.push(i); used += need;
  });
  if (page.length) pages.push(page);
  return pages;
}
export function lineAt(lines, t) {
  let i = -1;
  while (i + 1 < lines.length && lines[i + 1].t <= t + 0.15) i++;
  return i;
}
