/**
 * 按片名搜豆瓣，取封面和影片资料，只给后台添加自有资源用
 * ------------------------------------------------------------
 * 豆瓣没有公开的接口，这里用的是它手机网页自己在用的；查得太勤会被它暂时拒绝。
 * 豆瓣的图片只许在它自己的页面里显示，直接填外链在别的网站上是空白，所以封面都由服务器取回来。
 */
const { safeRequest } = require('./urlGuard');

const SITE = process.env.DOUBAN_URL || 'https://m.douban.com';
const IMAGES = process.env.DOUBAN_IMG_URL || 'https://img3.doubanio.com';
const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const MAX_RESULTS = 8;

const get = (url, options) =>
  safeRequest(url, { timeout: 8000, reuse: true, ...options, headers: { 'User-Agent': PHONE_UA, Referer: SITE + '/' } }).then((r) => r.data);

/** 取一张海报 → Buffer。size：s 宽 270，m 宽 540 */
async function poster(url, size) {
  const [id] = /\bp\d+(?=\.\w+)/.exec(String(url || '')) || [];
  if (!id) throw new Error('没有封面');
  return Buffer.from(await get(`${IMAGES}/view/photo/${size}_ratio_poster/public/${id}.jpg`, { responseType: 'arraybuffer' }));
}

/** 按片名搜 → [{ id, name, year, pic }]，pic 是能直接显示的小图 */
async function search(name) {
  const data = await get(`${SITE}/rexxar/api/v2/search?type=movie&start=0&count=20&q=${encodeURIComponent(name)}`);
  if (!data || !data.subjects) throw new Error('返回的不是搜索结果，可能查得太勤被拒绝了');
  const found = (data.subjects.items || []).filter((x) => ['movie', 'tv'].includes(x.target_type) && x.target).slice(0, MAX_RESULTS);
  return Promise.all(
    found.map(async ({ target: v }) => ({
      id: String(v.id),
      name: v.title || '',
      year: String(v.year || ''),
      pic: await poster(v.cover_url, 's').then((img) => 'data:image/jpeg;base64,' + img.toString('base64'), () => '')
    }))
  );
}

const names = (list, max) => (list || []).map((x) => x.name || x).filter(Boolean).slice(0, max).join(',');

/** 一部片的资料 → { info, cover }，info 的字段和后台表单一样，cover 是图片内容，没取到为 null */
async function detail(id) {
  const v = await get(`${SITE}/rexxar/api/v2/subject/${id}`);
  if (!v || !v.title) throw new Error('返回的不是影片资料');
  return {
    info: {
      type_name: names(v.genres, 2),
      year: String(v.year || ''),
      area: names(v.countries, 2),
      actor: names(v.actors, 10),
      director: names(v.directors, 3),
      content: String(v.intro || '').trim()
    },
    cover: await poster((v.pic && v.pic.large) || v.cover_url, 'm').catch((e) => {
      console.error('[own] 豆瓣封面没有取到:', e.message);
      return null;
    })
  };
}

module.exports = { search, detail };
