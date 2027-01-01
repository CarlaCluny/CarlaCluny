/**
 * 请求后端接口。只用到 GET / POST / PUT，用浏览器自带的 fetch 就够了，不必为此多下载一个请求库。
 * 返回 { data, status }；状态码不是 2xx 时抛出带 response 的错误。
 */
async function request(method, url, body, { timeout = 15000, headers = {}, ...options } = {}) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), timeout)
  try {
    const res = await fetch(url, {
      ...options,
      method,
      signal: ctl.signal,
      headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const text = await res.text()
    let data = text
    try {
      data = JSON.parse(text)
    } catch (e) {
      /* 站点信息接口返回的是编码过的文字 */
    }
    const response = { data, status: res.status }
    if (!res.ok) throw Object.assign(new Error(`请求失败（${res.status}）`), { response })
    return response
  } catch (e) {
    if (e.response) throw e
    throw new Error(ctl.signal.aborted ? '等太久了没有回应，请重试' : '网络不稳定，请重试')
  } finally {
    clearTimeout(timer)
  }
}

export const http = {
  get: (url, options) => request('GET', url, undefined, options),
  post: (url, body = {}, options) => request('POST', url, body, options),
  put: (url, body = {}, options) => request('PUT', url, body, options)
}
