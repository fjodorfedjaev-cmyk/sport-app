// Еженедельный ИИ-разбор тренировок.
//
// Вызовы:
//  * pg_cron (через pg_net) раз в час: заголовок x-cron-secret (секрет из Vault), тело { user_id };
//  * приложение при включении разбора: JWT пользователя в Authorization, тело не нужно.
// Неделя всегда вычисляется в базе (последняя законченная неделя по поясу и началу недели
// пользователя). Повторный разбор той же недели не делается (кроме ошибки, до 3 попыток).
// Ключ Anthropic берётся только из секрета ANTHROPIC_API_KEY и нигде не выводится.

import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.121.0'
import { emptyContent, toModelInput, type Units } from './modelInput.ts'
import { isValidContent, RESPONSE_SCHEMA, SYSTEM_PROMPT, trimContent } from './prompt.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

const MODEL = 'claude-sonnet-5-5'
// Короткий формат: ответ ~150 слов (несколько сотен токенов).
const MAX_TOKENS = 1200
const ALLOWED_ORIGINS = ['https://fjodorfedjaev-cmyk.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173']
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })
}

/** Понятный текст ошибки для пользователя (без технических подробностей и ключей). */
function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return 'Ключ Anthropic не подходит. Его нужно проверить в секретах Supabase.'
  }
  if (err instanceof Anthropic.BadRequestError) {
    if (/credit balance/i.test(err.message)) return 'На балансе Anthropic закончились деньги. Разбор повторится после пополнения.'
    return 'Сервис ИИ отклонил запрос. Попробуем ещё раз через час.'
  }
  if (err instanceof Anthropic.RateLimitError) return 'Сервис ИИ перегружен. Попробуем ещё раз через час.'
  if (err instanceof Anthropic.APIConnectionError || err instanceof Anthropic.InternalServerError || err instanceof Anthropic.APIError) {
    return 'Сервис ИИ временно недоступен. Попробуем ещё раз через час.'
  }
  if (err instanceof Error && err.message.startsWith('REVIEW:')) return err.message.slice(7)
  return 'Не удалось сделать разбор. Попробуем ещё раз через час.'
}

async function callModel(input: unknown) {
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), maxRetries: 2, timeout: 120_000 })
  const params: Anthropic.Beta.MessageCreateParamsNonStreaming = {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    // Без долгого размышления: цифры уже посчитаны, нужен короткий разбор.
    thinking: { type: 'between_tools' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: RESPONSE_SCHEMA } },
    // При отказе по правилам безопасности сервер сам повторит запрос на запасной модели.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: `Данные за неделю (JSON). Сделай короткий разбор: только главное.\n\n${JSON.stringify(input)}`,
    }],
  }
  const response = await client.beta.messages.create(params)

  if (response.stop_reason === 'refusal') throw new Error('REVIEW:ИИ отказался делать разбор этой недели.')
  if (response.stop_reason === 'max_tokens') throw new Error('REVIEW:Ответ ИИ оказался слишком длинным. Попробуем ещё раз через час.')
  const text = response.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('')
  let content: unknown
  try {
    content = JSON.parse(text)
  } catch {
    throw new Error('REVIEW:ИИ вернул ответ не по формату. Попробуем ещё раз через час.')
  }
  if (!isValidContent(content)) throw new Error('REVIEW:ИИ вернул ответ не по формату. Попробуем ещё раз через час.')
  return {
    content: trimContent(content as Record<string, unknown>),
    model: response.model,
    input_tokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0),
    output_tokens: response.usage.output_tokens,
  }
}

async function runReview(db: SupabaseClient, userId: string, weekStart: string, units: Units) {
  const update = (patch: Record<string, unknown>) =>
    db.from('weekly_reviews').update(patch).eq('user_id', userId).eq('week_start', weekStart)
  try {
    const { data: stats, error } = await db.rpc('weekly_review_stats', { p_user_id: userId, p_week_start: weekStart })
    if (error || !stats) throw new Error('REVIEW:Не удалось посчитать цифры недели. Попробуем ещё раз через час.')

    if (!stats.has_activity) {
      const { error: e2 } = await update({ status: 'empty', stats, content: emptyContent(stats), error_text: null })
      if (e2) throw e2
      return
    }

    const r = await callModel(toModelInput(stats, units))
    const { error: e3 } = await update({
      status: 'ok', stats, content: r.content, model: r.model,
      input_tokens: r.input_tokens, output_tokens: r.output_tokens, error_text: null,
    })
    if (e3) throw e3
    console.log(`weekly-review ok week=${weekStart} in=${r.input_tokens} out=${r.output_tokens}`)
  } catch (err) {
    const text = friendlyError(err)
    console.error(`weekly-review error week=${weekStart}: ${err instanceof Error ? err.name + ' ' + err.message.slice(0, 300) : 'unknown'}`)
    await update({ status: 'error', error_text: text })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Кто вызывает: крон (секрет) или пользователь (JWT).
  let userId: string | null = null
  const secret = req.headers.get('x-cron-secret')
  if (secret) {
    const { data: ok } = await db.rpc('weekly_review_check_secret', { p_secret: secret })
    if (ok !== true) return json(req, { error: 'unauthorized' }, 401)
    const body = await req.json().catch(() => ({}))
    if (typeof body?.user_id === 'string' && UUID_RE.test(body.user_id)) userId = body.user_id
    if (!userId) return json(req, { error: 'user_id' }, 400)
  } else {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return json(req, { error: 'unauthorized' }, 401)
    const { data, error } = await db.auth.getUser(token)
    if (error || !data.user) return json(req, { error: 'unauthorized' }, 401)
    userId = data.user.id
  }

  const [{ data: role }, { data: settings }] = await Promise.all([
    db.from('user_roles').select('is_blocked').eq('user_id', userId).maybeSingle(),
    db.from('user_settings').select('ai_review_enabled, weight_unit, length_unit, distance_unit').eq('user_id', userId).maybeSingle(),
  ])
  if (!role || role.is_blocked) return json(req, { error: 'forbidden' }, 403)
  if (!settings?.ai_review_enabled) return json(req, { error: 'disabled' }, 409)

  const { data: weekStart } = await db.rpc('weekly_review_week', { p_user_id: userId })
  if (typeof weekStart !== 'string') return json(req, { error: 'week' }, 500)

  // Разбор этой недели уже есть или уже готовится — ничего не делаем.
  const { data: claim, error: claimError } = await db.rpc('weekly_review_claim', { p_user_id: userId, p_week_start: weekStart })
  if (claimError) return json(req, { error: 'claim' }, 500)
  if (claim !== 'claimed') return json(req, { status: claim, week_start: weekStart })

  const units: Units = {
    weight: settings.weight_unit === 'lb' ? 'lb' : 'kg',
    length: settings.length_unit === 'in' ? 'in' : 'cm',
    distance: settings.distance_unit === 'mi' ? 'mi' : 'km',
  }
  // Разбор идёт в фоне: приложение сразу получает «готовится» и следит за строкой.
  EdgeRuntime.waitUntil(runReview(db, userId, weekStart, units))
  return json(req, { status: 'pending', week_start: weekStart }, 202)
})
