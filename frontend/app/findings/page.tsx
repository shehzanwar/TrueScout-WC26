import type { Metadata } from "next"
import Link from "@/app/components/Link"
import { readdirSync, statSync } from "fs"
import path from "path"
import { getAllMatchups, getBrier, getPublishedForecasts, getTournamentAwards } from "@/lib/server-data"
import { COIN_BRIER, COIN_LOG_LOSS, summariseRecord, type SavedForecast, type Score } from "@/lib/forecasts"
import { withBase } from "@/lib/basePath"
import { FlagIcon } from "@/app/components/FlagIcon"

export const metadata: Metadata = {
  title: "Findings",
  description: "TrueScout forecast the 2026 World Cup knockout matches before they were played. Here is the record.",
}

const REPO_URL = "https://github.com/shehzanwar/TrueScout-WC26"

const FILE_DESCRIPTIONS: Record<string, string> = {
  "awards.json": "Boot, Glove and Golden Ball winners, plus the model's top-rated outfield players",
  "brier.json": "The nightly re-run's scores for each knockout match, not the forecasts saved before kickoff",
  "chat_index.json": "Compact tournament summary, made for the former chat assistant (its award names predate the final ones)",
  "insights.json": "Final title probabilities and top performers",
  "matchups.json": "Knockout fixtures by round, with scores; probabilities on finished matches are from the nightly re-run",
  "players.json": "Full player ratings, stats and match logs",
  "players_lite.json": "Smaller player list used for browsing and search",
  "published_forecasts.json": "The forecast saved before each kickoff, with its time and commit",
  "simulations.json": "Final Monte Carlo bracket output",
  "top_stats.json": "Leaders for goals, assists and defensive actions",
}

const CALIBRATION_EDGES = [0.5, 0.6, 0.7, 0.8, 0.9, 1.01]

type Call = {
  id: string
  round: string
  favourite: string
  other: string
  favProb: number
  winner: string
}

function toCall(r: SavedForecast): Call {
  const homeFav = r.probability >= 0.5
  return {
    id: r.event_id,
    round: r.round,
    favourite: homeFav ? r.home_team : r.away_team,
    other: homeFav ? r.away_team : r.home_team,
    favProb: homeFav ? r.probability : 1 - r.probability,
    winner: r.result,
  }
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const score = (v: number | null) => (v === null ? "—" : v.toFixed(3))
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)

function fileSize(bytes: number) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1000))} KB`
}

function listDataFiles() {
  const dir = path.join(process.cwd(), "public", "data")
  const entries = readdirSync(dir, { withFileTypes: true })
  const files = entries
    .filter((d) => d.isFile() && d.name.endsWith(".json"))
    .map((d) => ({ name: d.name, size: statSync(path.join(dir, d.name)).size }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const narrativeDir = path.join(dir, "narratives")
  const narratives = readdirSync(narrativeDir).filter((f) => f.endsWith(".json"))
  const narrativeBytes = narratives.reduce((sum, f) => sum + statSync(path.join(narrativeDir, f)).size, 0)
  return { files, narratives, narrativeBytes }
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
      <h2 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">{title}</h2>
      {children}
    </section>
  )
}

function ScoreRow({ label, s }: { label: string; s: Score }) {
  return (
    <tr>
      <td className="py-1.5">{label}</td>
      <td className="text-right">{s.n}</td>
      <td className="text-right">{score(s.brier)}</td>
      <td className="text-right">{score(s.logLoss)}</td>
      <td className="text-right">
        {s.favouritesRight}/{s.n}
      </td>
    </tr>
  )
}

function CallList({ title, calls, tone }: { title: string; calls: Call[]; tone: "hit" | "miss" }) {
  return (
    <Card title={title}>
      <ol className="divide-y divide-slate-800/60">
        {calls.map((c) => (
          <li key={c.id} className="py-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-slate-200">
                <FlagIcon name={c.favourite} size={13} /> {c.favourite}
                <span className="text-slate-600"> over </span>
                {c.other}
              </p>
              <p className="text-xs text-slate-500">
                {c.round} · {c.winner} advanced
              </p>
            </div>
            <span
              className={`text-sm font-bold tabular-nums shrink-0 ${tone === "hit" ? "text-emerald-400" : "text-rose-400"}`}
            >
              {pct(c.favProb)}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  )
}

export default async function FindingsPage() {
  const [forecasts, brier, matchups, awards] = await Promise.all([
    getPublishedForecasts(),
    getBrier(),
    getAllMatchups(),
    getTournamentAwards(),
  ])

  const record = summariseRecord(forecasts)
  const { saved, missing, total, model, modelOnMarket, market } = record
  const calls = saved.map(toCall)

  const champion = forecasts.find((r) => r.round === "Final")?.result
  const finalMatch = matchups["F"]?.matches?.[0]
  const championPath = forecasts
    .filter((r) => r.result === champion)
    .map((r) => {
      const isHome = r.home_team === champion
      return {
        id: r.event_id,
        round: r.round,
        opponent: isHome ? r.away_team : r.home_team,
        championProb: r.probability === null ? null : isHome ? r.probability : 1 - r.probability,
      }
    })
  const championSaved = championPath.filter((c) => c.championProb !== null)

  const hits = calls.filter((c) => c.winner === c.favourite).sort((a, b) => b.favProb - a.favProb)
  const misses = calls.filter((c) => c.winner !== c.favourite).sort((a, b) => b.favProb - a.favProb)

  const bins = CALIBRATION_EDGES.slice(0, -1)
    .map((low, i) => {
      const high = CALIBRATION_EDGES[i + 1]
      const inBin = calls.filter((c) => c.favProb >= low && c.favProb < high)
      return {
        label: high > 1 ? `${pct(low)} and up` : `${pct(low)} to ${pct(high)}`,
        n: inBin.length,
        predicted: mean(inBin.map((c) => c.favProb)),
        won: inBin.filter((c) => c.winner === c.favourite).length,
      }
    })
    .filter((b) => b.n > 0)

  const ball = awards?.golden_ball_winner
  const ballRank = ball ? awards.golden_ball_candidates.findIndex((c) => c.reep_id === ball.reep_id) : -1

  const data = listDataFiles()

  return (
    <div className="max-w-3xl lg:max-w-5xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Findings</h1>
        <p className="mt-1 text-sm text-slate-300">
          TrueScout forecast these matches before they were played. Brier score {score(model.brier)}, and the favourite
          advanced in {model.favouritesRight} of {model.n}.
        </p>
      </div>

      <Card title="The record: forecasts saved before kickoff">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-600">
              <th className="py-1 font-medium">Forecast</th>
              <th className="py-1 font-medium text-right">Matches</th>
              <th className="py-1 font-medium text-right">Brier</th>
              <th className="py-1 font-medium text-right">Log loss</th>
              <th className="py-1 font-medium text-right">Favourite won</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300 tabular-nums">
            <ScoreRow label="TrueScout model" s={model} />
            {modelOnMarket.n !== model.n && <ScoreRow label="Model, matches with odds" s={modelOnMarket} />}
            <ScoreRow label="Bookmaker odds, same matches" s={market} />
            <tr>
              <td className="py-1.5">Coin flip (50/50)</td>
              <td className="text-right">—</td>
              <td className="text-right">{score(COIN_BRIER)}</td>
              <td className="text-right">{score(COIN_LOG_LOSS)}</td>
              <td className="text-right">—</td>
            </tr>
          </tbody>
        </table>
        <p className="text-sm text-slate-400">
          Brier is the squared error of the probability; lower is better. {model.n} of {total} knockout matches are
          included.{" "}
          {missing.length > 0 && (
            <>
              Left out because no forecast was saved before kickoff:{" "}
              {missing.map((r) => `${r.home_team} v ${r.away_team}`).join(", ")}.
            </>
          )}
        </p>
        <ul className="text-xs text-slate-500 space-y-1 list-disc pl-4">
          <li>
            Each forecast is the last one saved before kickoff. Timing comes from the project&apos;s commit history; it
            does not show that every forecast had reached the live site.
          </li>
          <li>The model was changed during the tournament, so these come from several versions of it.</li>
          <li>
            The market figure uses bookmaker odds stored in the same save, with the draw split evenly to give odds of
            advancing. These are not closing odds or quoted to-advance prices.
          </li>
        </ul>
      </Card>

      {champion && (
        <Card title="Champion">
          <p className="text-lg text-slate-100 font-semibold">
            <FlagIcon name={champion} size={20} /> {champion}
          </p>
          {finalMatch?.is_completed && (
            <p className="text-sm text-slate-400">
              Final: {finalMatch.home.name} {finalMatch.home.score}–{finalMatch.away.score} {finalMatch.away.name}
            </p>
          )}
          <p className="text-sm text-slate-400">
            The model made {champion} the favourite in{" "}
            {championSaved.filter((c) => (c.championProb as number) >= 0.5).length} of their {championSaved.length}{" "}
            knockout matches with a saved forecast.
          </p>
          <ul className="text-sm divide-y divide-slate-800/60">
            {championPath.map((c) => (
              <li key={c.id} className="py-1.5 flex justify-between gap-3">
                <span className="text-slate-400">
                  {c.round} · {c.opponent}
                </span>
                <span className="tabular-nums text-slate-200">
                  {c.championProb === null ? "no saved forecast" : pct(c.championProb)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-600">
            The published data keeps only the final title simulation, so earlier title odds are not shown.
          </p>
        </Card>
      )}

      <Card title="Calibration">
        <p className="text-sm text-slate-500">
          Saved forecasts grouped by the probability given to the favourite. A well-calibrated model has the two
          percentages close together. These groups are small, so large gaps can be chance.
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-600">
              <th className="py-1 font-medium">Favourite&apos;s probability</th>
              <th className="py-1 font-medium text-right">Matches</th>
              <th className="py-1 font-medium text-right">Average predicted</th>
              <th className="py-1 font-medium text-right">Actually won</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60 text-slate-300 tabular-nums">
            {bins.map((b) => (
              <tr key={b.label}>
                <td className="py-1.5">{b.label}</td>
                <td className="text-right">{b.n}</td>
                <td className="text-right">{pct(b.predicted as number)}</td>
                <td className="text-right">{pct(b.won / b.n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <CallList title="Biggest hits" calls={hits.slice(0, 5)} tone="hit" />
        <CallList title="Biggest misses" calls={misses.slice(0, 5)} tone="miss" />
      </div>

      <Card title="The nightly re-run">
        <p className="text-sm text-slate-400">
          During the tournament a nightly job re-ran every completed match through the model, not just the next one, and
          replaced the number shown. That made the original forecasts look as if they came later. The re-run figures
          were {score(brier.summary.avg_brier_model)} and {brier.summary.n_correct} of {brier.summary.n_matches}; this
          page and the{" "}
          <Link href="/brier" className="text-emerald-500 hover:text-emerald-400">
            Track Record
          </Link>{" "}
          use the originals.
        </p>
      </Card>

      {awards && (
        <Card title="Awards">
          <ul className="text-sm divide-y divide-slate-800/60">
            {(
              [
                ["Golden Ball", ball, ""],
                ["Golden Boot", awards.golden_boot, awards.golden_boot ? `${awards.golden_boot.value} goals` : ""],
                ["Silver Boot", awards.silver_boot, awards.silver_boot ? `${awards.silver_boot.value} goals` : ""],
                ["Bronze Boot", awards.bronze_boot, awards.bronze_boot ? `${awards.bronze_boot.value} goals` : ""],
                ["Golden Glove", awards.golden_glove, awards.golden_glove?.detail ?? ""],
              ] as const
            ).map(([label, entry, detail]) =>
              entry ? (
                <li key={label} className="py-1.5 flex items-center gap-3">
                  <span className="w-28 shrink-0 text-xs font-semibold text-slate-500 uppercase">{label}</span>
                  <Link href={`/players/${entry.slug}`} className="flex-1 text-slate-200 hover:text-emerald-400">
                    <FlagIcon name={entry.national_team} size={13} /> {entry.name}
                  </Link>
                  <span className="text-slate-400 tabular-nums">{detail}</span>
                </li>
              ) : null,
            )}
          </ul>
          {ball && (
            <p className="text-sm text-slate-400">
              {ballRank >= 0
                ? `The model ranked ${ball.name} number ${ballRank + 1} among outfield players.`
                : `${ball.name} was not among the model's ${awards.golden_ball_candidates.length} highest-rated outfield players, led by ${awards.golden_ball_candidates[0]?.name}.`}{" "}
              <span className="text-slate-600">These ratings include the whole tournament.</span>
            </p>
          )}
        </Card>
      )}

      <Card title="Get the data">
        <ul className="text-sm divide-y divide-slate-800/60">
          {data.files.map((f) => (
            <li key={f.name} className="py-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <a href={withBase(`/data/${f.name}`)} className="font-mono text-emerald-500 hover:text-emerald-400">
                  {f.name}
                </a>
                <p className="text-xs text-slate-500">{FILE_DESCRIPTIONS[f.name] ?? "Exported data"}</p>
              </div>
              <span className="text-xs text-slate-600 tabular-nums shrink-0">{fileSize(f.size)}</span>
            </li>
          ))}
          <li className="py-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="font-mono text-slate-300">narratives/</span>
              <p className="text-xs text-slate-500">
                {data.narratives.length} written player scouting reports, one JSON file each. Example:{" "}
                <a href={withBase(`/data/narratives/${data.narratives[0]}`)} className="text-emerald-500 hover:text-emerald-400">
                  {data.narratives[0]}
                </a>
              </p>
            </div>
            <span className="text-xs text-slate-600 tabular-nums shrink-0">{fileSize(data.narrativeBytes)}</span>
          </li>
        </ul>
        <p className="text-sm text-slate-400">
          Code and pipeline:{" "}
          <a href={REPO_URL} className="text-emerald-500 hover:text-emerald-400">
            github.com/shehzanwar/TrueScout-WC26
          </a>
        </p>
      </Card>
    </div>
  )
}
