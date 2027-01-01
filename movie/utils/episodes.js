/** 从视频文件名认出是第几集，排好顺序 */

// 越靠前越可靠
const PATTERNS = [
  /第\s*(\d{1,4})\s*[集话話期回]/,
  /S\d{1,2}[\s._-]*E(\d{1,4})/i,
  /(?:^|[^a-z0-9])EP?[\s._-]?(\d{1,4})(?![\da-z])/i,
  /[[【(](\d{1,3})(?:v\d)?[\]】)]/,
  /\s-\s*(\d{1,3})(?:v\d)?(?=$|[\s[(【])/,
  /^(\d{1,3})(?=$|[\s._\-[【(、])/,
  /(?:^|[^\d.])(\d{1,3})$/
];

const baseName = (name) => name.replace(/\.[^.]+$/, '');
/** $ 和 # 在播放地址里是分隔符 */
const clean = (s) => String(s).replace(/[$#\s]+/g, ' ').trim().slice(0, 60);

/** 一个文件夹里的每个文件都认得出、而且不重复，才算集数，免得把年份、清晰度当成集数 */
function numbersOf(files) {
  for (const pattern of PATTERNS) {
    const list = files.map((f) => Number((pattern.exec(baseName(f.name)) || [])[1]));
    if (list.every((n) => Number.isInteger(n)) && new Set(list).size === list.length) return list;
  }
  return null;
}

const DIGITS = '零一二三四五六七八九';
/** 排序时把「第二季」当「第2季」，否则会按拼音排到「第一季」前面 */
const arabic = (s) =>
  s.replace(/([一二三四五六七八九]?)十([一二三四五六七八九]?)|[零一二三四五六七八九]/g, (m, tens, ones) =>
    m.includes('十') ? (tens ? DIGITS.indexOf(tens) : 1) * 10 + (ones ? DIGITS.indexOf(ones) : 0) : DIGITS.indexOf(m)
  );
const byName = (a, b) => arabic(a).localeCompare(arabic(b), 'zh', { numeric: true });

/** videos: [{ folder, name, … }] → 排好序并加上 title */
function toEpisodes(videos) {
  const folders = new Map();
  for (const v of videos) folders.set(v.folder, [...(folders.get(v.folder) || []), v]);
  const many = folders.size > 1;
  return [...folders.keys()].sort(byName).flatMap((folder) => {
    const files = folders.get(folder).sort((a, b) => byName(a.name, b.name));
    const numbers = files.length > 1 ? numbersOf(files) : null;
    const prefix = many && folder ? clean(folder.split('/').pop()) + ' ' : '';
    return files
      .map((f, i) => ({ ...f, n: numbers ? numbers[i] : i, title: prefix + (numbers ? `第${numbers[i]}集` : videos.length === 1 ? '正片' : clean(baseName(f.name))) }))
      .sort((a, b) => a.n - b.n)
      .map(({ n, ...f }) => f);
  });
}

/** 从分享标题猜片名：去掉后缀、括号里的说明、清晰度和集数 */
function guessName(title) {
  const text = baseName(String(title || '').replace(/^.*?(?:等\d+个文件)$/, (m) => m.replace(/等\d+个文件$/, '')));
  const inner = /《([^》]+)》/.exec(text);
  if (inner) return inner[1].trim();
  return text
    .replace(/[[【(（][^\]】)）]*[\]】)）]/g, ' ')
    .replace(/(?:\b(?:19|20)\d{2}\b|\b\d{3,4}p\b|\b[48]k\b|全\s*\d+\s*[集话]|更新?至?\s*\d+\s*[集话]?|S\d{1,2}(?:E\d+)?\b|国语|中字|高清|蓝光|完结).*$/i, ' ')
    .replace(/[._]+/g, ' ')
    .trim()
    .slice(0, 100);
}

module.exports = { toEpisodes, guessName };
