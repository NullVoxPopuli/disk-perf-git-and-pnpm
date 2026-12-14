import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { linkSync, lstatSync, readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { arch, cpus, platform, release, totalmem } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const usage = `node benchmark.mjs --confirm-clean --output FILE [--runs 5] [--warmup 1] [--offline]
Run in a pristine disposable clone only. Deletes generated dependencies and build outputs
with git clean -Xfd and git clean -fd. Counts must be 1–100. Use a new external file.
Preparation runs pnpm install. Use --offline to time pnpm install --offline.`

function requireState(ok, message) {
  if (!ok) throw Error(message)
}

export function parse(args) {
  const options = { runs: 5, warmup: 1, offline: false }
  const seen = new Set()
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]
    requireState(!seen.has(flag), 'Duplicate option')
    seen.add(flag)
    if (flag === '--confirm-clean') continue
    if (flag === '--offline') options.offline = true
    else if (flag === '--output') {
      options.output = args[++i]
      requireState(options.output && !options.output.startsWith('-'), 'Missing output path')
    } else {
      requireState(flag === '--runs' || flag === '--warmup', 'Unknown option')
      const count = args[++i]
      requireState(/^(?:[1-9]\d?|100)$/.test(count), 'Expected count from 1 to 100')
      options[flag.slice(2)] = Number(count)
    }
  }
  requireState(seen.has('--confirm-clean') && options.output, usage)
  return options
}

const prepare = ['pnpm', 'install']
const clean = [['git', 'clean', '-Xfd'], ['git', 'clean', '-fd']]
const install = offline => offline ? [...prepare, '--offline'] : prepare

export async function measure({ runs, warmup, offline }, run, check, now = process.hrtime.bigint) {
  const timed = install(offline)
  const samples = []
  for (let i = 0; i < warmup; i++) {
    await check(i > 0)
    await run(prepare)
  }
  for (let i = 0; i < runs; i++) {
    await check(true)
    const start = now()
    await run(clean[0])
    await run(clean[1])
    const end = now()
    const before = now()
    await run(timed)
    const after = now()
    samples.push({ clean: Number(end - start) / 1e9, install: Number(after - before) / 1e9 })
  }
  await check(true, false)
  return samples
}

export function stats(values) {
  requireState(values.length && values.every(n => Number.isFinite(n) && n >= 0), 'Invalid samples')
  const sorted = values.toSorted((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  const average = xs => xs.reduce((sum, x) => sum + x, 0) / xs.length
  const mean = average(values)
  return {
    median: values.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    mean, min: sorted[0], max: sorted.at(-1),
    populationSD: Math.sqrt(average(values.map(x => (x - mean) ** 2)))
  }
}

const stat = path => lstatSync(path, { throwIfNoEntry: false })

// Resolve existing ancestors even if pnpm hasn't created its store yet.
export function external(root, path) {
  root = realpathSync(root)
  let parent = resolve(root, path)
  const missing = []
  while (!stat(parent)) {
    missing.unshift(basename(parent))
    parent = dirname(parent)
  }
  const target = join(realpathSync(parent), ...missing)
  const rel = relative(root.toLowerCase(), target.toLowerCase())
  requireState(isAbsolute(rel) || rel.startsWith('..' + sep), 'Expected a path outside the checkout')
  return target
}

export function lock(root) {
  const path = root + '.benchmark.lock'
  const token = randomUUID()
  writeFileSync(path, token, { flag: 'wx', mode: 0o600 })
  return () => {
    if (stat(path)?.isFile() && readFileSync(path, 'utf8') === token) unlinkSync(path)
  }
}

export function publish(path, result) {
  const temp = join(dirname(path), '.' + randomUUID())
  writeFileSync(temp, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  try {
    linkSync(temp, path) // Atomic creation, including when another writer wins the race.
  } finally {
    unlinkSync(temp)
  }
}

export function command(cwd, [exe, ...args], signal, capture = false) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const group = process.platform !== 'win32'
    const child = spawn(exe, args, {
      cwd, detached: group, stdio: ['ignore', capture ? 'pipe' : 2, 2],
      env: { ...process.env, LC_ALL: 'C', GIT_OPTIONAL_LOCKS: '0', npm_config_frozen_lockfile: 'true' }
    })
    let output = ''
    child.stdout?.setEncoding('utf8').on('data', chunk => { output += chunk })
    function stop() {
      if (!child.pid) return
      if (!group) return child.kill()
      try { process.kill(-child.pid, 'SIGTERM') } catch (err) {
        if (err.code !== 'ESRCH') reject(err)
      }
    }
    signal.addEventListener('abort', stop, { once: true })
    child.on('error', reject)
    child.on('close', (code, killed) => {
      signal.removeEventListener('abort', stop)
      if (signal.aborted) reject(signal.reason)
      else if (code !== 0) reject(Error(`${basename(exe)} exited with ${killed ?? code}`))
      else resolve(output.trimEnd())
    })
  })
}

// A fresh clone starts with no generated paths, even empty or ignored directories.
// Only installs made during this locked run can introduce these specific trees.
export async function inspect(root, git, generated, populated, previewClean = true) {
  const tracked = new Set((await git('ls-files', '-z')).split('\0').filter(Boolean))
  const directories = new Set()
  for (const file of tracked) {
    for (let i = file.indexOf('/'); i !== -1; i = file.indexOf('/', i + 1)) {
      directories.add(file.slice(0, i))
    }
  }
  function walk(prefix) {
    for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
      const path = prefix + entry.name
      if (path === '.git') continue
      if (entry.isDirectory() && directories.has(path)) walk(path + '/')
      else if (entry.isDirectory() && populated && generated.has(path)) continue
      else requireState(entry.isFile() && tracked.has(path), 'Unexpected path: ' + path)
    }
  }
  for (const path of generated) {
    if (populated && path.endsWith('/node_modules')) {
      requireState(stat(join(root, path))?.isDirectory(), 'Missing dependencies: ' + path)
    }
  }
  const status = await git('status', '--porcelain=v1', '--ignored=matching', '--untracked-files=normal')
  for (const line of status.split('\n').filter(Boolean)) {
    requireState(populated && /^(!!|\?\?) /.test(line) && generated.has(line.slice(3).replace(/\/$/, '')),
      'Unexpected Git status: ' + line)
  }
  if (!previewClean) return walk('')
  const targets = new Set()
  for (const [, , flags] of clean) {
    const preview = await git('clean', '-n', flags)
    for (const line of preview.split('\n').filter(Boolean)) {
      const path = /^Would remove (.+)\/$/.exec(line)?.[1]
      requireState(populated && generated.has(path), 'Unexpected clean preview: ' + line)
      targets.add(path)
    }
  }
  // Previewing large trees takes time. Check for unexpected entries again at the boundary.
  walk('')
  if (populated) {
    for (const path of generated) {
      if (path.endsWith('/node_modules')) requireState(targets.has(path), 'Missing dependencies: ' + path)
    }
    console.error('Clean scope:', [...targets].join(', '))
  }
}

// Pin the reviewed fixture tree and configuration, independently of README edits.
const workload = {
  frameworks: '144431b2db6c1ad124d0c51cc4d70f6436083eb7',
  '.npmrc': 'b4a643d740211e6288ca7a36133d356a5fecdd4a',
  '.gitignore': '794ee513b1bc06c53aa22c07154a63a923b7a936',
  'package.json': 'd522d5853414b450bdf0c6a38c30ef5f76b52975',
  'pnpm-workspace.yaml': '5a88228cf4a908046661e5b34d1c9eb52f666b3e',
  'pnpm-lock.yaml': '490c2e4fa8da2c3ac7837c948baac18b41c503a9'
}

async function main(args, signal) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage)
  const options = parse(args)
  const root = realpathSync(process.cwd())
  const [major, minor] = process.versions.node.split('.').map(Number)
  requireState(major > 22 || major === 22 && minor >= 11, 'Requires Node >= 22.11.0')
  requireState(root === dirname(realpathSync(fileURLToPath(import.meta.url))) &&
    stat(join(root, '.git'))?.isDirectory(), 'Run from a standalone disposable clone')
  requireState(!Object.keys(process.env).some(k => /^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|CONFIG|OBJECT_DIRECTORY|CEILING_DIRECTORIES)/i.test(k)),
    'Unset Git overrides')
  for (let dir = dirname(root); ; dir = dirname(dir)) {
    requireState(!stat(join(dir, '.git')), 'Nested checkout')
    if (dir === dirname(dir)) break
  }
  const output = external(root, options.output)
  requireState(!stat(resolve(options.output)) && stat(dirname(output))?.isDirectory(), 'Use a new file in an existing directory')
  const git = (...args) => command(root, ['git', ...args], signal, true)
  const gitVersion = await git('--version')
  requireState(realpathSync(await git('rev-parse', '--show-toplevel')) === root, 'Wrong Git root')
  const commit = await git('rev-parse', '--verify', 'HEAD')
  const branch = await git('symbolic-ref', 'HEAD')
  const ids = await git('rev-parse', ...Object.keys(workload).map(path => 'HEAD:' + path))
  requireState(ids === Object.values(workload).join('\n'), 'Unreviewed workload')
  const fixtures = (await git('ls-tree', '--name-only', 'HEAD:frameworks')).split('\n')
  const generated = new Set(['node_modules', 'frameworks/nuxtjs/.nuxt', 'frameworks/sveltekit/.svelte-kit',
    ...fixtures.map(name => 'frameworks/' + name + '/node_modules')])
  let pnpm = ['pnpm']
  if (process.platform === 'win32' && process.env.PNPM_CJS) {
    const entry = process.env.PNPM_CJS
    requireState(isAbsolute(entry) && basename(entry) === 'pnpm.cjs', 'Expected absolute path to pnpm.cjs')
    pnpm = [process.execPath, external(root, entry)]
  }
  const query = (...args) => command(root, [...pnpm, ...args], signal, true)
  const releaseLock = lock(root)
  try {
    let store
    async function check(populated, previewClean) {
      for (const file of ['index.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-apply', 'rebase-merge', 'BISECT_START', 'sequencer']) {
        requireState(!stat(join(root, '.git', file)), 'Git operation in progress')
      }
      requireState(await git('rev-parse', 'HEAD') === commit && await git('symbolic-ref', 'HEAD') === branch,
        'Checkout changed')
      requireState(!(await git('ls-files', '-v')).split('\n').some(line => !line.startsWith('H ')),
        'Unsupported index flags')
      requireState(external(root, output) === output && !stat(output), 'Output changed')
      if (populated) requireState(external(root, await query('store', 'path')) === store, 'Store changed')
      await inspect(root, git, generated, populated, previewClean)
    }
    await check(false, false)
    const version = await query('--version')
    requireState(version === '10.2.1', 'Requires pnpm 10.2.1')
    requireState(['false', 'undefined'].includes(await query('config', 'get', 'ignore-scripts')), 'Enable lifecycle scripts')
    const storePath = await query('store', 'path')
    requireState(isAbsolute(storePath), 'Invalid store path')
    store = external(root, storePath)
    console.error('Disposable checkout:', root, '\nRunning git clean -Xfd then git clean -fd after installation')
    const samples = await measure(options, ([exe, ...args]) =>
      command(root, [...(exe === 'pnpm' ? pnpm : [exe]), ...args], signal), check)
    const cleanStats = stats(samples.map(s => s.clean))
    const installStats = stats(samples.map(s => s.install))
    signal.throwIfAborted()
    publish(output, {
      schema: 1, status: 'success', commit, runs: options.runs, warmup: options.warmup,
      mode: options.offline ? 'offline' : 'default', store: 'external, warmed by preparation',
      commands: { prepare, clean, install: install(options.offline) },
      launcher: pnpm.length === 1 ? 'pnpm' : 'node pnpm.cjs', frozenLockfile: true,
      versions: { node: process.version, git: gitVersion, pnpm: version },
      system: { os: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model ?? null,
        ramBytes: totalmem(), filesystem: null, disk: null },
      unit: 'seconds', samples, summary: { clean: cleanStats, install: installStats }
    })
    console.error(`Medians: clean ${cleanStats.median.toFixed(1)}s, install ${installStats.median.toFixed(1)}s`)
  } finally {
    releaseLock()
  }
}

if (process.argv[1] && stat(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const controller = new AbortController()
  for (const name of ['SIGINT', 'SIGTERM']) process.on(name, () => controller.abort(Error(name)))
  main(process.argv.slice(2), controller.signal).catch(error => {
    console.error('Benchmark incomplete:', error.message)
    process.exitCode = 1
  })
}
