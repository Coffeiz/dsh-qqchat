import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-workspace'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-client-connection'
import { DshQQBridge } from './session/agent-bridge.js'
import { resolveConfig } from './config.js'
import { QQChatDatabase } from './storage/db.js'
import { QQChatLogger } from './shared/logging.js'
import { MemoryEngine } from './storage/memory.js'
import { QQMediaStore } from './media/store.js'
import { QQApiClient } from './gateway/api.js'
import { QQBindService } from './gateway/auth.js'
import { createQQChatRpc } from './transport/rpc.js'
import { QQChatRuntime } from './session/runtime.js'
import { loadQQChatPluginRecordWriters } from './session/registration.js'
import { runMigrations } from './migrations/index.js'
import type { QQChatPersistence } from './migrations/qqchat-display-events.js'
import type { LoggerLike, QQChatConfigInput } from './types.js'

const qqChatPluginRecordWriters = await loadQQChatPluginRecordWriters()

export const name = 'dsh-qqchat'
export const inject = ['connection', 'agents', 'agentDefaultModel', 'commands', 'llm', 'tools', 'webServer', 'workspaceRegistry', 'sessionPersistence', 'sessionData'] as const satisfies readonly (keyof Context)[]

export async function apply(ctx: Context, inputConfig: QQChatConfigInput = {}): Promise<void> {
  const config = resolveConfig(inputConfig)
  mkdirSync(config.dataDir, { recursive: true, mode: 0o700 })
  const baseLogger = (ctx as unknown as { logger?: LoggerLike }).logger || console
  const logger = new QQChatLogger(baseLogger)
  if (qqChatPluginRecordWriters === 0) {
    logger.warn?.('[dsh-qqchat] 当前 DSH 未导出插件记录 API；被动消息仍保存在 QQ 数据库，不写入不兼容的 Session 事件')
  }
  const persistence = (ctx as unknown as { sessionPersistence?: QQChatPersistence }).sessionPersistence
  if (persistence) {
    await runMigrations(persistence, logger)
  } else {
    logger.warn?.('[dsh-qqchat] 当前 DSH 未提供 Session 持久化服务，跳过旧 Session 迁移')
  }

  const db = new QQChatDatabase(join(config.dataDir, 'qqchat.sqlite'))
  const api = new QQApiClient(db, config)
  const auth = new QQBindService(db, config)
  const memory = new MemoryEngine(ctx, db, config, logger)
  const media = new QQMediaStore(db, ctx, logger)
  const bridge = new DshQQBridge(ctx, db, memory, config, api, logger)
  const runtime = new QQChatRuntime(ctx, db, api, auth, memory, bridge, config, logger, media)

  ctx.connection.rpc.handle('/qqchat', createQQChatRpc(runtime))
  ctx.effect(() => {
    void (async () => {
      await runtime.start()
    })().catch(error => logger.error?.(error))
    return () => runtime.stop()
  }, 'dsh-qqchat runtime')
}

export type { QQChatConfig, QQChatConfigInput } from './types.js'
export { QQChatDatabase } from './storage/db.js'
export { normalizeQQDispatch } from './gateway/normalize.js'

export default { name, inject, apply }
