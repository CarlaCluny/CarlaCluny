/** 后台「自有资源」：登录夸克、按分享链接添加影片 */
const express = require('express');
const { authenticateAdmin } = require('../middleware/adminAuth');
const own = require('../utils/own');
const quark = require('../utils/quark');
const douban = require('../utils/douban');
const { resolveOwn } = require('../utils/relay');
const { getList, searchUrl } = require('../utils/source');
const { parseHome, readSiteInfo } = require('../utils/siteInfo');

const router = express.Router();
router.use(authenticateAdmin);

/** 出错时把原因直接告诉站长，不认识的错误只记日志 */
function reason(e) {
  if (e.name === 'QuarkError') return e.message;
  console.error('[own] 后台操作失败:', e);
  if (e.code === 'ER_NO_SUCH_TABLE') return '数据表没有建成，请给数据库账号建表（CREATE）权限，再重启网站';
  return '操作失败，请看后端日志';
}

const handle = (work) => async (req, res) => {
  try {
    res.json({ success: true, ...(await work(req)) });
  } catch (e) {
    res.json({ success: false, message: reason(e) });
  }
};

// ---------- 夸克账号 ----------

router.get('/', handle(async () => {
  const { cookie, nickname, expired, settings } = await own.readAccount();
  return { account: { signedIn: !!cookie, nickname, expired }, settings, list: await own.listAll() };
}));

router.get('/capacity', handle(async () => ({ data: await own.withAccount(quark.capacity) })));

router.post('/login', handle(async () => ({ data: await quark.startLogin() })));

router.get('/login/:token', handle(async (req) => {
  const done = await quark.checkLogin(req.params.token);
  if (done) await own.signIn(done);
  return { done: !!done };
}));

/** 扫不了码时，从浏览器里复制登录信息 */
router.post('/cookie', handle(async (req) => {
  const cookie = String(req.body.cookie || '').replace(/^\s*cookie\s*:/i, '').replace(/[\r\n]+/g, ' ').trim();
  if (!/=/.test(cookie) || cookie.length > 20000) throw new quark.QuarkError('登录信息不对，要复制完整的 Cookie');
  const jar = { cookie };
  const { nickname } = await quark.whoAmI(jar);
  await own.signIn({ jar, nickname });
  return {};
}));

router.delete('/login', handle(async () => void (await own.signOut())));

router.put('/settings', handle(async (req) => {
  const { title, mode, relayMax } = req.body;
  const settings = {
    title: String(title || '').trim().slice(0, 20) || '自有资源',
    mode: mode === 'relay' ? 'relay' : 'auto',
    relayMax: Math.min(Math.max(Math.floor(Number(relayMax)) || 0, 0), 500)
  };
  await own.saveAccount({ settings: JSON.stringify(settings) });
  return { settings };
}));

// ---------- 影片 ----------

router.post('/preview', handle(async (req) => {
  const { name, episodes } = await own.readShare(req.body.link, req.body.passcode);
  return { name, episodes: episodes.map(({ title, name: file, size }) => ({ title, file, size })) };
}));

/** 采集源里的同名影片，资料是全的，不用再查一次 */
async function searchSource(name) {
  const { api } = parseHome((await readSiteInfo()).hot_db);
  if (!api) return [];
  const { list } = await getList(api, searchUrl(api, name, 1));
  const text = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|\s+/g, ' ').trim();
  return list.slice(0, 12).map((v) => ({
    name: text(v.vod_name), pic: v.vod_pic || '', type_name: text(v.type_name), year: text(v.vod_year), area: text(v.vod_area),
    actor: text(v.vod_actor), director: text(v.vod_director), content: text(v.vod_content || v.vod_blurb)
  }));
}

/** 夸克里没有封面和简介，按片名去豆瓣和采集源里找。有一边没回应就只给另一边的 */
router.get('/match', handle(async (req) => {
  const name = String(req.query.name || '').trim();
  if (!name) return { data: [] };
  const [fromDouban, fromSource] = await Promise.allSettled([douban.search(name), searchSource(name)]);
  for (const [who, r] of [['豆瓣', fromDouban], ['采集源', fromSource]]) if (r.reason) console.error(`[own] ${who}没有回应:`, r.reason.message);
  if (fromDouban.reason && fromSource.reason) throw new quark.QuarkError('豆瓣和采集源都没有回应，请稍后再试，或者自己填');
  return {
    data: [
      ...(fromDouban.value || []).map((v) => ({ ...v, from: '豆瓣' })),
      ...(fromSource.value || []).map((v) => ({ ...v, from: '采集源' }))
    ],
    message: fromDouban.reason ? '豆瓣暂时没有回应，只找了采集源' : ''
  };
}));

/** 用豆瓣的这一部：资料直接给，封面存一份到自己网站 */
router.post('/douban/:id(\\d+)', handle(async (req) => {
  const { info, cover } = await douban.detail(req.params.id).catch((e) => {
    console.error('[own] 豆瓣详情没有取到:', e.message);
    throw new quark.QuarkError('豆瓣暂时没有给出资料，过一会儿再试，或者自己填');
  });
  return { data: { ...info, ...(cover ? { pic: await own.saveCover(cover) } : {}) }, message: cover ? '' : '豆瓣的封面没有取到，可以自己上传一张' };
}));

/** 上传一张封面 */
router.post('/cover', handle(async (req) => ({
  pic: await own.saveCover(Buffer.from(String(req.body.image || '').replace(/^data:[^,]*,/, ''), 'base64'))
})));

router.post('/vods', handle((req) => own.saveVod(0, req.body)));
router.put('/vods/:id(\\d+)', handle((req) => own.saveVod(Number(req.params.id), req.body)));
router.post('/vods/:id(\\d+)/refresh', handle((req) => own.refreshVod(Number(req.params.id))));
router.delete('/vods/:id(\\d+)', handle(async (req) => void (await own.removeVod(Number(req.params.id)))));

/** 在后台把整部都存到网盘，进度在列表里看 */
router.post('/vods/:id(\\d+)/save', handle((req) => own.saveAhead(Number(req.params.id))));

/** 试播第一集，看能不能放、是直连还是转发 */
router.post('/vods/:id(\\d+)/test', handle(async (req) => {
  const { vod } = await own.getOwnVod(Number(req.params.id));
  const link = vod && (/\$(own:\d+)/.exec(vod.vod_play_url) || [])[1];
  if (!link) throw new quark.QuarkError('先上架，并且至少有一集');
  const origin = `${req.protocol}://${req.get('host')}`;
  return { data: await resolveOwn({ movieUrl: link, fresh: true, viewer: 'admin', origin, detail: true }) };
}));

module.exports = router;
