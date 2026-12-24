// 第三方接口组件出错时会把整个请求（含 QQ 登录信息）打印出来，所以让 console 静音，
// 播放器自己的日志只走这里，且只写文字。
const write = (s) => (...a) => s.write(a.map(String).join(' ') + '\n');
export const log = write(process.stdout);
export const logError = write(process.stderr);
for (const k of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table']) console[k] = () => {};
