import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, measure, stats, external, lock, inspect, command, publish } from './benchmark.mjs'

const cli = fileURLToPath(new URL('./benchmark.mjs', import.meta.url))
const options = parse(['--confirm-clean', '--output', 'result.json', '--offline'])

test('help and invalid invocation work with no executables available', () => {
  for (const args of [['--help'], [], ['--confirm-clean'], ['--output', 'x'], ['--unknown']]) {
    const result = spawnSync(process.execPath, [cli, ...args], { env: { PATH: '' } })
    assert.equal(result.status, args[0] === '--help' ? 0 : 1)
    assert.doesNotMatch(String(result.stderr), /spawn/)
  }
  for (const flag of ['--runs', '--warmup']) {
    for (const n of ['0', '-1', '1.5', '101', '1e99', '9007199254740993', '--offline', undefined]) {
      assert.throws(() => parse(['--confirm-clean', '--output', 'x', flag, n]))
    }
  }
  assert.equal(options.runs, 5)
  assert.equal(options.warmup, 1)
  assert.equal(parse(['--confirm-clean', '--output', 'x']).offline, false)
})

test('only paired operations are timed, one preparation and five pairs', async () => {
  const events = []
  let tick = 0n
  const samples = await measure(options, async args => events.push(args.join(' ')),
    async () => events.push('check'), () => {
      events.push('clock')
      return tick += 123456789n
    })
  assert.deepEqual(events, ['check', 'pnpm install', ...Array(5).fill([
    'check', 'clock', 'git clean -Xfd', 'git clean -fd', 'clock',
    'clock', 'pnpm install --offline', 'clock'
  ]).flat(), 'check'])
  assert.deepEqual(samples, Array(5).fill({ clean: 0.123456789, install: 0.123456789 }))
})

test('any failed stage stops immediately without fallback', async () => {
  for (let fail = 1; fail <= 7; fail++) {
    let calls = 0
    await assert.rejects(measure(options, async () => {
      if (++calls === fail) throw Error('failed')
    }, async () => {}), /failed/)
    assert.equal(calls, fail)
  }
})

test('phase statistics preserve raw values and use population deviation', () => {
  assert.deepEqual(stats([1]), { median: 1, mean: 1, min: 1, max: 1, populationSD: 0 })
  const raw = [4, 1, 3, 2]
  assert.deepEqual(stats(raw), { median: 2.5, mean: 2.5, min: 1, max: 4, populationSD: Math.sqrt(1.25) })
  assert.deepEqual(raw, [4, 1, 3, 2])
  assert.equal(stats([8, 2, 1]).median, 2)
  for (const n of [NaN, Infinity, -1, null]) assert.throws(() => stats([n]))
  assert.throws(() => stats([]))
})

function sandbox(t) {
  const base = mkdtempSync(join(tmpdir(), 'benchmark-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const root = join(base, 'checkout')
  mkdirSync(root)
  return { base, root }
}

test('real Git rejects unknown paths and only cleans owned outputs', async t => {
  const { base, root } = sandbox(t)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C' } }).trimEnd()
  git('init', '-q')
  writeFileSync(join(root, '.gitignore'), 'node_modules/\ntmp/\n')
  git('add', '.gitignore')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    'commit', '-qm', 'fixture')
  const modules = 'frameworks/angular/node_modules'
  const allowed = new Set([modules, 'node_modules', 'generated'])
  const check = (populated = false) => inspect(root, git, allowed, populated)
  await check()
  for (const path of ['personal', 'tmp', 'node_modules', 'elsewhere/node_modules']) {
    mkdirSync(join(root, path), { recursive: true })
    await assert.rejects(check(), /Unexpected/)
    rmSync(join(root, path.split('/')[0]), { recursive: true })
  }
  writeFileSync(join(root, '.gitignore'), 'modified')
  await assert.rejects(check(), /status/)
  writeFileSync(join(root, '.gitignore'), 'node_modules/\ntmp/\n')
  mkdirSync(join(root, 'frameworks/angular'), { recursive: true })
  writeFileSync(join(root, 'frameworks/angular/package.json'), '{}')
  git('add', 'frameworks')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    'commit', '-qm', 'fixture manifest')
  const sentinel = join(base, 'keep')
  writeFileSync(sentinel, 'safe')
  for (const path of allowed) {
    mkdirSync(join(root, path))
    writeFileSync(join(root, path, 'dependency'), 'owned')
  }
  await check(true)
  await assert.rejects(inspect(root, (...args) => args[0] === 'clean' ? 'Would remove tmp/' : git(...args),
    allowed, true), /preview/)
  git('clean', '-Xfd')
  git('clean', '-fd')
  await check()
  assert.equal(readFileSync(sentinel, 'utf8'), 'safe')
})

test('aliases, exclusive ownership and atomic no-overwrite', t => {
  const { base, root } = sandbox(t)
  const alias = join(base, 'alias')
  symlinkSync(root, alias, 'junction')
  for (const path of [root, join(alias, 'missing', 'result'), 'local']) {
    assert.throws(() => external(root, path))
  }
  const release = lock(root)
  assert.throws(() => lock(root), /EEXIST/)
  release()
  const old = lock(root)
  writeFileSync(root + '.benchmark.lock', 'another run')
  old()
  assert.throws(() => lock(root), /EEXIST/)
  const file = external(root, join(base, 'result.json'))
  publish(file, { success: true })
  assert.throws(() => publish(file, {}), /EEXIST/)
  assert.deepEqual(JSON.parse(readFileSync(file)), { success: true })
})

test('real subprocess exit, launch failure and interruption', async t => {
  const { root } = sandbox(t)
  const controller = new AbortController()
  const run = code => command(root, [process.execPath, '-e', code], controller.signal, true)
  assert.equal(await run('console.log(42)'), '42')
  await assert.rejects(run('process.exit(7)'), /exited with 7/)
  await assert.rejects(command(root, [join(root, 'missing')], controller.signal), /ENOENT/)
  const pending = run('setInterval(() => {}, 1000)')
  controller.abort()
  await assert.rejects(pending, /aborted/)
})

test('custom warmups precede all destructive commands and failed checks stop the run', async () => {
  const calls = []
  let checks = 0
  await assert.rejects(measure({ ...options, warmup: 2 }, async args => calls.push(args.join(' ')),
    async populated => {
      assert.equal(populated, checks > 0)
      if (++checks === 3) throw Error('unexpected file')
    }), /unexpected file/)
  assert.deepEqual(calls, ['pnpm install', 'pnpm install'])
})

test('a small local dependency installs offline with a private store', async t => {
  const { root, base } = sandbox(t)
  const env = { ...process.env, npm_config_store_dir: join(base, 'store'), COREPACK_ENABLE_NETWORK: '0' }
  const pnpm = (...args) => spawnSync('pnpm', args, { cwd: root, env, encoding: 'utf8' })
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    name: 'fixture', packageManager: 'pnpm@10.2.1', dependencies: { local: 'file:local' }
  }))
  if (pnpm('--version').stdout?.trim() !== '10.2.1') return t.skip('pnpm 10.2.1 unavailable')
  mkdirSync(join(root, 'local'))
  writeFileSync(join(root, 'local/package.json'), '{"name":"local","version":"1.0.0"}')
  const result = pnpm('install', '--offline', '--no-frozen-lockfile')
  assert.equal(result.status, 0, result.stderr + result.stdout)
  const run = args => command(root, args, new AbortController().signal)
  writeFileSync(join(root, '.npmrc'), 'store-dir=' + join(base, 'store') + '\n')
  await run(['pnpm', 'install', '--offline'])
  assert.equal(JSON.parse(readFileSync(join(root, 'node_modules/local/package.json'))).version, '1.0.0')
})

test('default measurement preserves the manual install command', async () => {
  const calls = []
  await measure(parse(['--confirm-clean', '--output', 'x', '--runs', '1']),
    async args => calls.push(args.join(' ')), async () => {})
  assert.deepEqual(calls, ['pnpm install', 'git clean -Xfd', 'git clean -fd', 'pnpm install'])
})
