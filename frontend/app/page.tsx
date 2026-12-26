import { getSimulations, getPublishedForecasts, getAllMatchups, getTopPlayers, getInsights, getTournamentStats, getTournamentAwards } from "@/lib/server-data"
import type { Matchup } from "@/lib/api"
import HomeCards from "./components/HomeCards"
import { summariseRecord } from "@/lib/forecasts"

export default async function HomePage() {
  const [simData, forecasts, allMatchups, topPlayers, insights, tournamentStats, awards] = await Promise.all([
    getSimulations().catch(() => null),
    getPublishedForecasts().catch(() => []),
    getAllMatchups().catch(() => null),
    getTopPlayers(5, 0.5).catch(() => []),
    getInsights().catch(() => null),
    getTournamentStats().catch(() => null),
    getTournamentAwards().catch(() => null),
  ])

  const championsRound = simData?.rounds.find((r) => r.round === "W")
  const champions = championsRound?.teams ?? simData?.rounds.at(-1)?.teams ?? []

  const record = summariseRecord(forecasts)

  // Flatten all matches across rounds into one chronological list
  const allMatches: Matchup[] = allMatchups
    ? Object.values(allMatchups).flatMap((r) => r.matches)
    : []

  // MatchOfTheDay: earliest scheduled (not yet completed) match
  const upcomingMatches = allMatches
    .filter((m) => !m.is_completed)
    .sort((a, b) => a.match_date.localeCompare(b.match_date))
  const matchOfTheDay = upcomingMatches[0] ?? null

  // InsightOfTheDay: biggest model vs market gap among upcoming matches
  const insightMatch = upcomingMatches
    .filter((m) => m.home.model_advance_prob != null && m.home.market_advance_prob != null)
    .sort(
      (a, b) =>
        Math.abs((b.home.model_advance_prob ?? 0) - (b.home.market_advance_prob ?? 0)) -
        Math.abs((a.home.model_advance_prob ?? 0) - (a.home.market_advance_prob ?? 0)),
    )[0] ?? null

  // Final match result (for champion card)
  const finalMatch = allMatchups?.["F"]?.matches?.[0] ?? null

  return (
    <div className="max-w-5xl 2xl:max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          {simData
            ? `${simData.n_iterations.toLocaleString()} simulations · final run ${simData.run_date}`
            : "Final results"}
        </p>
      </div>

      <HomeCards
        champions={champions}
        record={record}
        matchOfTheDay={matchOfTheDay}
        insightMatch={insightMatch}
        topPlayers={topPlayers}
        overnight={insights?.overnight ?? null}
        bracketSlots={simData?.bracket_slots ?? []}
        tournamentStats={tournamentStats}
        awards={awards}
        finalMatch={finalMatch}
      />
    </div>
  )
}
