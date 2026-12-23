/**
 * 采集源 HTML 净化（服务端，白名单）
 * 简介等字段来自不可信的采集源，而前端用 innerHTML 渲染。
 * 单次扫描：白名单标签重写成不带属性的裸标签，其它完整标签删除，
 * 剩余的 < 和 > 一律转义。输出中的 < 只可能来自白名单标签，
 * 因此嵌套、残缺标签都无法拼回可执行内容。
 */
const ALLOWED_TAGS = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'span', 'div', 'ul', 'ol', 'li']);
const HTML_FIELDS = ['vod_content', 'vod_blurb'];

function sanitizeHtml(input) {
  if (input === null || input === undefined) return input;
  return String(input)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(\/?)([a-z][a-z0-9]*)\b[^<>]*>|<!--[\s\S]*?-->|[<>]/gi, (m, slash, tag) => {
      if (tag) {
        const t = tag.toLowerCase();
        return ALLOWED_TAGS.has(t) ? '<' + slash + t + '>' : '';
      }
      if (m === '<') return '&lt;';
      if (m === '>') return '&gt;';
      return '';
    });
}

function sanitizeVod(vod) {
  if (!vod || typeof vod !== 'object') return vod;
  for (const f of HTML_FIELDS) {
    if (vod[f] !== undefined) vod[f] = sanitizeHtml(vod[f]);
  }
  return vod;
}

module.exports = { sanitizeHtml, sanitizeVod };
