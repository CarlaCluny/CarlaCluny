/**
 * 海报小图
 * 采集源给的是原图：腾讯有一张 7MB 的，爱奇艺每张约 1MB，而手机上一张卡片只有一百多像素宽。
 * 这里按各家图片站自己的缩图规则换成合适的尺寸，认不出的地址原样使用。
 */
const RULES = [
  // 优酷、芒果
  [/^https?:\/\/(m\.ykimg|\d*img\.hitv)\.com\/[^?]+$/, (url, width) => `${url}?x-oss-process=image/resize,w_${width}/format,webp`],
  // 腾讯
  [/^https?:\/\/([\w-]+\.)?puui\.qpic\.cn\/vcover_vt_pic\/[^?]+\/0$/, (url, width) => `${url}?imageView2/2/w/${width}/format/webp`],
  // 哔哩哔哩
  [/^https?:\/\/i\d\.hdslb\.com\/bfs\/[^?@]+\.(png|jpe?g)$/, (url, width) => `${url}@${width}w.webp`],
  // 爱奇艺只有固定的几档，原来就小的（260×360）不用换
  [
    /^https?:\/\/pic\d+\.iqiyipic\.com\/image\/[^?]+_579_772\.(png|jpg)$/,
    (url, width) => url.replace(/_579_772\.\w+$/, width > 405 ? '_579_772.webp' : '_405_540.webp')
  ]
]

/** width 是图片像素宽度：卡片用默认值，大图用 720 */
export function posterUrl(url, width = 400) {
  const rule = RULES.find(([match]) => match.test(url || ''))
  return rule ? rule[1](url, width).replace(/^http:/, 'https:') : url
}

/** 给 <img v-bind> 用；小图取不到时由 watchPosters 换回原图 */
export function poster(url, width) {
  const src = posterUrl(url, width)
  return src === url ? { src } : { src, 'data-full': url }
}

/** 在页面最外层接住图片出错：还有原图可用就换上，不让各处自己的出错处理提前生效 */
export function watchPosters() {
  document.addEventListener(
    'error',
    (e) => {
      const full = e.target.dataset?.full
      if (!full) return
      e.stopImmediatePropagation()
      delete e.target.dataset.full
      e.target.src = full
    },
    true
  )
}
