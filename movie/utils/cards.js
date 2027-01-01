/**
 * 列表、搜索、首页只需要影片卡片上的几项，简介等大段文字不发，体积能小到原来的五分之一。
 * 前 5 部会用在首页轮播图里，带一小段简介。
 */
const { sanitizeVod } = require('./sanitize');

const FIELDS = [
  'vod_id', 'vod_name', 'vod_pic', 'vod_remarks', 'vod_total', 'vod_year', 'vod_area', 'vod_hits_week', 'type_id', 'type_name'
];

function toCards(list) {
  return list.map((vod, i) => {
    const card = {};
    for (const key of FIELDS) {
      if (vod[key] !== undefined && vod[key] !== null && vod[key] !== '') card[key] = vod[key];
    }
    if (card.vod_id === undefined) card.vod_id = vod.id;
    if (i < 5) card.vod_blurb = String(vod.vod_content || vod.vod_blurb || '').replace(/<[^>]*>/g, '').replace(/&nbsp;|\s+/g, ' ').trim().slice(0, 160);
    return sanitizeVod(card);
  });
}

module.exports = { toCards };
