import path from 'node:path'
import { fileURLToPath } from 'node:url'
import preact from '@preact/preset-vite'
import { defineConfig, type UserConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { discoverApps } from '../scripts/discover.mjs'
import { builtStamp } from './built.ts'
import { devServer } from './devServer.ts'
import { integrityMap, sizesMap } from './integrity.ts'
import { offlinePolicy } from './offlinePolicy.ts'
import { ortOffline } from './ortOffline.ts'
import { themeBoot } from './themeBoot.ts'
import { wasmEmbed } from './wasmEmbed.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const shared = {
  resolve: {
    alias: {
      '@shared': path.join(root, 'src'),
    },
  },
  publicDir: false as const,
}

function productionBuild(outDir: string, input: string, emptyOutDir: boolean): UserConfig['build'] {
  return {
    outDir,
    emptyOutDir,
    sourcemap: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: { input },
  }
}

export function devConfig(): UserConfig {
  const input: Record<string, string> = {
    store: path.join(root, 'store/index.html'),
    style: path.join(root, 'style/index.html'),
  }
  for (const app of discoverApps(root)) {
    input[`apps/${app.slug}`] = path.join(root, 'apps', app.slug, 'index.html')
  }
  return {
    root,
    ...shared,
    plugins: [devServer(), themeBoot(), preact(), wasmEmbed(), ortOffline(), integrityMap(), sizesMap(), builtStamp()],
    build: {
      rollupOptions: { input },
    },
  }
}

export function appBuildConfig(slug: string): UserConfig {
  return {
    root,
    ...shared,
    base: './',
    plugins: [themeBoot(), preact(), wasmEmbed(), ortOffline(), offlinePolicy({ kind: 'app', slug }), builtStamp(), viteSingleFile()],
    build: productionBuild(
      path.join(root, 'build/tmp', slug),
      path.join(root, 'apps', slug, 'index.html'),
      true,
    ),
  }
}

export function styleBuildConfig(): UserConfig {
  return {
    root,
    ...shared,
    base: './',
    plugins: [themeBoot(), preact(), offlinePolicy({ kind: 'page', title: 'Stijlen' }), builtStamp(), viteSingleFile()],
    build: productionBuild(
      path.join(root, 'build/tmp/style'),
      path.join(root, 'style/index.html'),
      true,
    ),
  }
}

export function storeBuildConfig(): UserConfig {
  return {
    root,
    ...shared,
    base: './',
    plugins: [themeBoot(), preact(), offlinePolicy({ kind: 'store' }), integrityMap(), sizesMap(), builtStamp(), viteSingleFile()],
    build: productionBuild(path.join(root, 'dist'), path.join(root, 'store/index.html'), false),
  }
}

export default defineConfig(({ command }) => {
  const target = process.env.BUILD_TARGET
  if (command === 'serve') return devConfig()
  if (!target) {
    throw new Error('Use npm run build. A plain vite build does not produce self-contained HTML files.')
  }
  if (target === 'store') return storeBuildConfig()
  if (target === 'style') return styleBuildConfig()
  return appBuildConfig(target)
})
