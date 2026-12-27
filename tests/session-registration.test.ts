import assert from 'node:assert/strict'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import test from 'node:test'
import { loadQQChatPluginRecordWriters, profileNameFromArgv } from '../src/session/registration.js'

test('parses a separated or inline DSH profile argument', () => {
  assert.equal(profileNameFromArgv(['node', 'dsh', '--profile', 'web']), 'web')
  assert.equal(profileNameFromArgv(['node', 'dsh', '--profile=qqchat']), 'qqchat')
  assert.equal(profileNameFromArgv(['node', 'dsh', '--profile']), undefined)
})

test('resolves CLI, plugin, and persistence split-tree session copies', async t => {
  // 在仓库外解析，避免 CLI 样例向上找到项目开发依赖中的第四份 Session。
  const root = await mkdtemp(resolve(tmpdir(), 'qqchat-session-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await cp(resolve('tests/fixtures/session-registration'), root, { recursive: true })
  const cliEntry = resolve(root, 'cli/entry.js')
  const pluginEntry = resolve(root, 'plugin/entry.js')
  const resolved = await loadQQChatPluginRecordWriters({ anchors: [cliEntry, pluginEntry], argv: ['node', cliEntry] })

  const cliRequire = createRequire(cliEntry)
  const pluginRequire = createRequire(pluginEntry)
  const persistenceRequire = createRequire(pluginRequire.resolve('@deepseek-ai/dsh-session-persistence'))
  const cliSession = await import(cliRequire.resolve('@deepseek-ai/dsh-session-store')) as { appendPluginRecord?: unknown }
  const pluginSession = await import(pluginRequire.resolve('@deepseek-ai/dsh-session-store')) as { appendPluginRecord?: unknown }
  const persistenceSession = await import(persistenceRequire.resolve('@deepseek-ai/dsh-session-store')) as { appendPluginRecord?: unknown }

  assert.equal(resolved, 3)
  assert.equal(typeof cliSession.appendPluginRecord, 'function')
  assert.equal(typeof pluginSession.appendPluginRecord, 'function')
  assert.equal(typeof persistenceSession.appendPluginRecord, 'function')
})
