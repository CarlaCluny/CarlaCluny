import { promises as fs } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import zlib from 'node:zlib'

const brotli = promisify(zlib.brotliCompress)
const gzip = promisify(zlib.gzip)

/** 打包后把前台程序压到最小存好，服务器直接发，不用每次访问现压 */
export default function precompress() {
  let outDir
  return {
    name: 'precompress',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      const assets = (await fs.readdir(path.join(outDir, 'assets'))).map((name) => `assets/${name}`)
      const files = [...assets, 'hls.min.js'].filter((name) => /\.(js|css)$/.test(name))
      await Promise.all(
        files.map(async (name) => {
          const file = path.join(outDir, name)
          const raw = await fs.readFile(file)
          const params = { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length }
          await fs.writeFile(file + '.br', await brotli(raw, { params }))
          await fs.writeFile(file + '.gz', await gzip(raw, { level: 9 }))
        })
      )
    }
  }
}
