/**
 * Forecasts saved before kickoff (public/data/published_forecasts.json, rebuilt
 * from git history by scripts/published_forecasts.py).
 */
import type { BrierEntry, BrierSummary, Matchup } from "./api"

export interface PublishedForecast {
  event_id: string
  round: string
  home_team: string
  away_team: string
  kickoff: string
  published_at: string | null
  commit: string | null
  /** Probability that home_team advances; null when nothing was saved in time. */
  probability: number | null
  market_probability: number | null
  result: string
}

export type SavedForecast = PublishedForecast & { probability: number }

export interface Score {
  n: number
  brier: number
  logLoss: number
  favouritesRight: number
}

export const COIN_BRIER = 0.25
export const COIN_LOG_LOSS = Math.LN2

export function scoreForecasts(items: { p: number; homeAdvanced: boolean }[]): Score {
  const n = items.length
  let brier = 0
  let logLoss = 0
  let favouritesRight = 0
  for (const { p, homeAdvanced } of items) {
    brier += (p - (homeAdvanced ? 1 : 0)) ** 2
    const given = Math.min(0.99, Math.max(0.01, homeAdvanced ? p : 1 - p))
    logLoss -= Math.log(given)
    if (p >= 0.5 === homeAdvanced) favouritesRight++
  }
  return { n, brier: brier / n, logLoss: logLoss / n, favouritesRight }
}

/** Model and market scores; the market is compared only on matches that have both. */
export function summariseRecord(rows: PublishedForecast[]) {
  const saved = rows.filter((r): r is SavedForecast => r.probability !== null)
  const missing = rows.filter((r) => r.probability === null)
  const withMarket = saved.filter((r) => r.market_probability !== null)
  const homeAdvanced = (r: PublishedForecast) => r.result === r.home_team
  return {
    saved,
    missing,
    total: rows.length,
    model: scoreForecasts(saved.map((r) => ({ p: r.probability, homeAdvanced: homeAdvanced(r) }))),
    modelOnMarket: scoreForecasts(withMarket.map((r) => ({ p: r.probability, homeAdvanced: homeAdvanced(r) }))),
    market: scoreForecasts(
      withMarket.map((r) => ({ p: r.market_probability as number, homeAdvanced: homeAdvanced(r) })),
    ),
  }
}

/** Probability, saved before kickoff, that `team` would advance past `opponent`. */
export function savedProbability(rows: PublishedForecast[], team: string, opponent: string): number | null {
  const row = rows.find(
    (r) =>
      (r.home_team === team && r.away_team === opponent) || (r.home_team === opponent && r.away_team === team),
  )
  if (!row || row.probability === null) return null
  return row.home_team === team ? row.probability : 1 - row.probability
}

/**
 * Finished matches carry the forecast saved before kickoff instead of the number
 * in the final export. Where none was saved they are blanked and flagged.
 */
export function withSavedForecasts(matches: Matchup[], rows: PublishedForecast[]): Matchup[] {
  const byEvent = new Map(rows.map((r) => [r.event_id, r]))
  return matches.map((m) => {
    if (!m.is_completed) return m
    const row = byEvent.get(m.event_id)
    const flip = row ? row.home_team !== m.home.name : false
    const side = (v: number | null | undefined, away: boolean) =>
      v === null || v === undefined ? null : flip !== away ? 1 - v : v
    return {
      ...m,
      no_saved_forecast: !row || row.probability === null,
      home: {
        ...m.home,
        model_advance_prob: side(row?.probability, false),
        market_advance_prob: side(row?.market_probability, false),
      },
      away: {
        ...m.away,
        model_advance_prob: side(row?.probability, true),
        market_advance_prob: side(row?.market_probability, true),
      },
    }
  })
}

/** The stored forecasts in the shape the Track Record components read. */
export function toTrackRecord(rows: PublishedForecast[]): { entries: BrierEntry[]; summary: BrierSummary } {
  const ordered = [...rows].sort((a, b) => a.kickoff.localeCompare(b.kickoff))
  const entries = ordered.map((r): BrierEntry => {
    const outcome = r.result === r.home_team
    const one = (p: number | null) => (p === null ? null : scoreForecasts([{ p, homeAdvanced: outcome }]))
    const model = one(r.probability)
    const market = one(r.market_probability)
    return {
      event_id: r.event_id,
      run_date: (r.published_at ?? r.kickoff).slice(0, 10),
      round: r.round,
      home_team: r.home_team,
      away_team: r.away_team,
      advanced_team: r.result,
      model_prob: r.probability,
      market_prob: r.market_probability,
      brier_model: model?.brier ?? null,
      brier_market: market?.brier ?? null,
      log_loss_model: model?.logLoss ?? null,
      log_loss_market: market?.logLoss ?? null,
    }
  })

  const record = summariseRecord(rows)
  const hasMarket = record.market.n > 0
  return {
    entries,
    summary: {
      n_matches: record.model.n,
      n_with_market: record.market.n,
      n_correct: record.model.favouritesRight,
      avg_brier_model: record.model.brier,
      avg_brier_market: hasMarket ? record.market.brier : null,
      avg_log_loss_model: record.model.logLoss,
      avg_log_loss_market: hasMarket ? record.market.logLoss : null,
      coin_flip_brier: COIN_BRIER,
      coin_flip_log_loss: COIN_LOG_LOSS,
      brier_skill_vs_coin: 1 - record.model.brier / COIN_BRIER,
      brier_skill_vs_market: hasMarket ? 1 - record.modelOnMarket.brier / record.market.brier : null,
    },
  }
}
