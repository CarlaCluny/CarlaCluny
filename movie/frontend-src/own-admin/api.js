/** 后台接口；登录状态和后台其他页面共用 */
export async function call(method, path, data) {
  let body
  try {
    const res = await fetch('/admin/own' + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
      body: data ? JSON.stringify(data) : undefined
    })
    body = await res.json()
    if (res.status === 401 || res.status === 403) body = { message: '后台登录过期了，请重新登录后台' }
  } catch (e) {
    throw new Error('网络不通，请稍后再试')
  }
  if (!body.success) throw new Error(body.message || '操作失败')
  return body
}
