// @ts-check
import child_process from 'child_process'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import electron from 'electron'
import esbuild from 'esbuild'

const isDev = !process.argv.includes('--prod')

if (process.platform === 'linux') {
  mkdirSync('dist', { recursive: true })
  const xml = 'src/wayland/ext-data-control-v1.xml'
  child_process.execFileSync('wayland-scanner', ['client-header', xml, 'dist/ext-data-control-v1.h'])
  child_process.execFileSync('wayland-scanner', ['private-code', xml, 'dist/ext-data-control-v1.c'])
  child_process.execFileSync('cc', [
    '-shared', '-fPIC', '-O2', '-Idist', '-I' + resolve(dirname(process.execPath), '../include/node'),
    'src/wayland/copy.c', 'dist/ext-data-control-v1.c', '-lwayland-client',
    '-o', 'dist/wayland-copy.node'
  ], { stdio: 'inherit' })
}

const electronRunner = (() => {
  /** @type {child_process.ChildProcess | null} */
  let handle = null
  return {
    restart () {
      console.info('Restarting Electron process.')

      if (handle) handle.kill()
      const args = ['.']
      handle = child_process.spawn(String(electron), args, {
        stdio: 'inherit'
      })
    }
  }
})()

const visionBuild = await esbuild.build({
  entryPoints: ['src/vision/link-worker.ts'],
  bundle: true,
  platform: 'node',
  outfile: 'dist/vision.js'
})

const mainContext = await esbuild.context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  minify: !isDev,
  platform: 'node',
  external: ['@particle/dbus-next', './wayland-copy.node', 'electron', 'uiohook-napi', 'electron-overlay-window'],
  outfile: 'dist/main.js',
  define: {
    'process.env.STATIC': (isDev) ? '"../build/icons"' : '"."',
    'process.env.VITE_DEV_SERVER_URL': (isDev) ? '"http://localhost:5173"' : 'null'
  },
  plugins: (isDev) ? [{
    name: 'electron-runner',
    setup (build) {
      build.onEnd((result) => {
        if (!result.errors.length) electronRunner.restart()
      })
    }
  }] : []
})

if (isDev) {
  await mainContext.watch()
} else {
  await mainContext.rebuild()
  mainContext.dispose()
}
