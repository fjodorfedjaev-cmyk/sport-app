// Готовит цифры из weekly_review_stats (метрика) для модели: единицы пользователя,
// русские подписи, подходы строкой. Сами цифры не пересчитываются — только перевод единиц.

export interface Units {
  weight: 'kg' | 'lb'
  length: 'cm' | 'in'
  distance: 'km' | 'mi'
}

type J = Record<string, unknown>

const MUSCLE: Record<string, string> = {
  chest: 'Грудь', back: 'Спина', legs: 'Ноги', shoulders: 'Плечи', arms: 'Руки', core: 'Пресс',
  glutes: 'Ягодицы', full_body: 'Всё тело', other: 'Другое',
}
const MEASURE: Record<string, string> = {
  chest_cm: 'Грудь', waist_cm: 'Талия', hips_cm: 'Бёдра', shoulders_cm: 'Плечи', neck_cm: 'Шея', biceps_cm: 'Бицепс',
  forearm_cm: 'Предплечье', thigh_cm: 'Бедро', calf_cm: 'Икра', body_fat_pct: 'Процент жира',
}
const TREND: Record<string, string> = {
  up: 'рост', plateau: 'застой', down: 'спад', steady: 'без явных изменений', insufficient: 'мало данных',
}
const GOAL_TYPE: Record<string, string> = {
  body_weight: 'вес тела', exercise_weight: 'рабочий вес в упражнении', exercise_reps: 'повторы в упражнении',
  cardio: 'кардио', frequency: 'тренировок в неделю', measurement: 'замер тела',
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d

export function makeConverters(u: Units) {
  const w = (kg: unknown) => { const n = num(kg); return n === null ? null : round(u.weight === 'lb' ? n * 2.20462 : n, 1) }
  const len = (cm: unknown) => { const n = num(cm); return n === null ? null : round(u.length === 'in' ? n / 2.54 : n, 1) }
  const dist = (m: unknown) => { const n = num(m); return n === null ? null : round(u.distance === 'mi' ? n / 1609.344 : n / 1000, 2) }
  const time = (sec: unknown) => {
    const n = num(sec)
    if (n === null) return null
    const s = Math.round(n), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
  }
  const pace = (secPerKm: unknown) => { const n = num(secPerKm); return n === null ? null : time(u.distance === 'mi' ? n * 1.609344 : n) }
  return { w, len, dist, time, pace }
}

export function toModelInput(stats: J, u: Units): J {
  const c = makeConverters(u)
  const wl = u.weight === 'lb' ? 'lb' : 'кг'
  const dl = u.distance === 'mi' ? 'mi' : 'км'
  const ll = u.length === 'in' ? 'дюйм' : 'см'

  const muscles = (o: unknown) => Object.fromEntries(Object.entries((o ?? {}) as J).map(([k, v]) => [MUSCLE[k] ?? k, v]))
  const metrics = (m: J | undefined) => m && ({
    тренировок: m.workouts,
    минут: m.minutes,
    [`тоннаж_${wl}`]: c.w(m.tonnage_kg),
    силовых_подходов: m.sets,
    подходы_по_группам: muscles(m.sets_by_muscle),
    ...(m.sets_by_muscle_avg_week ? { подходы_по_группам_в_среднем_за_неделю: muscles(m.sets_by_muscle_avg_week) } : {}),
    [`кардио_дистанция_${dl}`]: c.dist(m.cardio_distance_m),
    кардио_время: c.time(m.cardio_duration_sec),
    [`кардио_темп_мин_на_${dl}`]: c.pace(m.cardio_pace_sec_per_km),
    кардио_наклон_средний_проц: m.cardio_incline_avg_pct,
  })
  const pct = (o: unknown) => {
    const x = (o ?? {}) as J
    return {
      тренировок: x.workouts, минут: x.minutes, тоннаж: x.tonnage_kg, силовых_подходов: x.sets,
      кардио_дистанция: x.cardio_distance_m, кардио_время: x.cardio_duration_sec, кардио_темп_сек: x.cardio_pace_sec_per_km,
    }
  }
  const compare = (o: unknown) => {
    const x = (o ?? {}) as J
    return { сейчас: metrics(x.cur as J), раньше: metrics(x.prev as J), изменение_проц: pct(x.change_pct) }
  }

  const setStr = (s: unknown, tracking: string) => {
    const [reps, kg, sec] = (Array.isArray(s) ? s : []) as (number | null)[]
    if (tracking === 'duration' || (reps == null && sec != null)) return c.time(sec) ?? '?'
    if (kg != null && kg > 0) return `${reps ?? '?'}×${c.w(kg)}`
    return tracking === 'weight_reps' ? `${reps ?? '?'}×свой вес` : `${reps ?? '?'}`
  }

  const strength = ((stats.strength ?? []) as J[]).map((e) => {
    const tracking = String(e.tracking ?? '')
    const best = e.best_set as J | null
    return {
      упражнение: e.exercise,
      группа: MUSCLE[String(e.muscle_group)] ?? e.muscle_group ?? null,
      ...(e.per_hand ? { вес: 'на руку (одна гантель)' } : {}),
      ...(e.per_side ? { повторы: 'на каждую сторону' } : {}),
      делал_на_прошлой_неделе: e.done_last_week,
      тренд: TREND[String(e.trend)] ?? e.trend,
      тренировок_без_улучшения: e.sessions_without_progress,
      лучший_подход: best ? { дата: best.date, повторы: best.reps, [wl]: c.w(best.weight_kg) } : null,
      выполнения: ((e.sessions ?? []) as J[]).map((s) => ({
        дата: s.date,
        подходы: ((s.sets ?? []) as unknown[]).map((x) => setStr(x, tracking)).join(', '),
        ...(num(s.e1rm_kg) !== null ? { [`расчётный_максимум_${wl}`]: c.w(s.e1rm_kg) } : {}),
      })),
    }
  })

  const cardio = ((stats.cardio ?? []) as J[]).map((e) => {
    const l = e.longest as J | null
    return {
      упражнение: e.exercise,
      делал_на_прошлой_неделе: e.done_last_week,
      по_неделям: ((e.by_week ?? []) as J[]).map((x) => ({
        неделя_с: x.week_start, тренировок: x.sessions, [`дистанция_${dl}`]: c.dist(x.distance_m), время: c.time(x.duration_sec),
        [`темп_мин_на_${dl}`]: c.pace(x.pace_sec_per_km), наклон_проц: x.incline_avg_pct,
      })),
      самая_длинная: l ? { дата: l.date, [`дистанция_${dl}`]: c.dist(l.distance_m), время: c.time(l.duration_sec) } : null,
    }
  })

  const body = (stats.body ?? {}) as J
  const meas = Object.fromEntries(Object.entries((body.measurements ?? {}) as J).map(([k, v]) => {
    const x = v as J
    const conv = k === 'body_fat_pct' ? (n: unknown) => num(n) : c.len
    return [`${MEASURE[k] ?? k}, ${k === 'body_fat_pct' ? '%' : ll}`, {
      последнее: conv(x.last), дата: x.last_date, '4_недели_назад': conv(x.month_ago), изменение_за_4_недели: conv(x.change_month),
    }]
  }))

  const goals = ((stats.goals ?? []) as J[]).map((g) => {
    const type = String(g.type)
    const timed = type === 'cardio' && g.target_duration_sec != null
    let unit = ''
    let conv: (v: unknown) => unknown = (v) => v
    if (type === 'body_weight' || type === 'exercise_weight') { unit = g.per_hand ? `${wl} (одна гантель)` : wl; conv = c.w }
    else if (type === 'measurement') {
      if (g.measurement_field === 'body_fat_pct') unit = '%'
      else { unit = ll; conv = c.len }
    } else if (type === 'cardio') { unit = timed ? 'время' : dl; conv = timed ? c.time : c.dist }
    else if (type === 'exercise_reps') unit = g.per_side ? 'повторов на сторону' : 'повторов'
    else if (type === 'frequency') unit = 'тренировок в неделю'
    return {
      цель: g.title ?? null,
      вид: GOAL_TYPE[type] ?? type,
      ...(g.exercise ? { упражнение: g.exercise } : {}),
      ...(g.measurement_field ? { замер: MEASURE[String(g.measurement_field)] ?? g.measurement_field } : {}),
      единица: unit,
      цель_значение: timed ? `${c.dist(g.target_value)} ${dl} за ${c.time(g.target_duration_sec)}` : conv(g.target_value),
      ...(g.target_reps ? { на_повторов_не_меньше: g.target_reps } : {}),
      ...(g.target_weeks ? { недель_подряд: g.target_weeks } : {}),
      старт: conv(g.start_value),
      сейчас: conv(g.current),
      неделю_назад: conv(g.week_ago),
      '4_недели_назад': type === 'frequency' ? g.month_ago : conv(g.month_ago),
      ...(type === 'frequency' ? { примечание: '4_недели_назад — среднее за неделю за последние 4 недели' } : {}),
      срок: g.deadline ?? null,
      создана: g.created,
      достигнута: g.reached,
    }
  })

  const profile = (stats.profile ?? {}) as J
  return {
    единицы: { вес: wl, дистанция: dl, длина: ll },
    разбираемая_неделя: { с: stats.week_start, по: stats.week_end },
    профиль: {
      возраст: profile.age ?? null,
      [`рост_${ll}`]: c.len(profile.height_cm),
      пол: profile.sex === 'male' ? 'мужской' : profile.sex === 'female' ? 'женский' : null,
    },
    прошлая_неделя_записей: stats.last_week,
    weeks: ((stats.weeks ?? []) as J[]).map((x) => ({ неделя_с: x.week_start, ...metrics(x) })),
    week_vs_prev: compare(stats.week_vs_prev),
    month_vs_prev: compare(stats.month_vs_prev),
    strength,
    cardio,
    body: {
      [`средний_вес_по_неделям_${wl}`]: ((body.weight_weekly ?? []) as J[]).map((x) => ({ неделя_с: x.week_start, вес: c.w(x.avg_kg), взвешиваний: x.entries })),
      замеры: meas,
    },
    goals,
    planned_next_week: stats.planned_next_week ?? [],
    notes: stats.notes ?? [],
  }
}

/** Короткий итог для недели без записей (модель не вызывается). */
export function emptyContent(stats: J) {
  const m = (stats.month_vs_prev ?? {}) as J
  const cur = (m.cur ?? {}) as J
  const prev = (m.prev ?? {}) as J
  const month: string[] = []
  if (num(cur.workouts) || num(prev.workouts)) {
    month.push(`За последние 4 недели — тренировок: ${cur.workouts ?? 0}, за 4 недели до них — ${prev.workouts ?? 0}.`)
  }
  return {
    summary: 'На прошлой неделе записей не было: ни тренировок, ни взвешиваний, ни замеров.',
    trends: { week_vs_prev: [], month_vs_prev: month },
  }
}
