import assert from 'node:assert/strict'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { checkSessionLog, SessionId, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import { resolveQQSessionPreset } from '../src/session/agent-bridge.js'

test('Host Session events survive the persistence inspection boundary for preset recovery', async () => {
  const ctx = new Context()
  await ctx.plugin(SessionStore)

  const sessionId = SessionId('qqchat-preset-persistence')
  const header: SessionHeader = { version: SESSION_FORMAT_VERSION, id: sessionId, createdAt: 1, cwd: '/workspace', isSeeded: false }
  const log = checkSessionLog(sessionId, header, undefined, undefined, 'snapshot')
  const data = new ArraySessionData(log, ctx.sessionData)
  const session = ctx.sessions.prepare(data, { mode: 'create' })
  ctx.sessions.enter(session)
  ctx.sessions.announce(session)
  session.append('agent-preset/selected', { agentPreset: 'code' })
  const events: readonly SessionEvent[] = structuredClone(await data.readEvents())
  assert.equal(resolveQQSessionPreset(data.header, events), 'code')
  await ctx.fiber.dispose()
})
