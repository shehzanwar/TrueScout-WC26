import type { Metadata } from "next"
import { getBrier, getPublishedForecasts } from "@/lib/server-data"
import { toTrackRecord } from "@/lib/forecasts"
import SummaryCards from "./SummaryCards"
import MatchLogTable from "./MatchLogTable"
import CalibrationScatter from "./CalibrationScatter"
import BiggestCalls from "./BiggestCalls"
import BrierTimeline from "./BrierTimeline"
import ValuePickScoreboard from "./ValuePickScoreboard"

export const metadata: Metadata = {
  title: "Track Record",
  description: "TrueScout's forecasts for the WC 2026 knockout matches, made before they were played, next to bookmaker odds and results.",
  openGraph: {
    title: "Track Record · TrueScout WC 2026",
    description: "Forecasts made before kickoff, graded against bookmaker odds and results.",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
}

export default async function BrierPage() {
  const [forecasts, rerun] = await Promise.all([getPublishedForecasts(), getBrier()])
  const data = toTrackRecord(forecasts)
  const missing = forecasts.filter((r) => r.probability === null)
  const isEmpty = data.summary.n_matches === 0

  return (
    <div className="max-w-6xl 2xl:max-w-7xl mx-auto space-y-6">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Track Record</h1>
        <p className="mt-1 text-sm text-slate-300">
          TrueScout forecast these matches before they were played. Brier score{" "}
          {data.summary.avg_brier_model?.toFixed(3)}, and the favourite advanced in {data.summary.n_correct} of{" "}
          {data.summary.n_matches}.
        </p>
        {missing.length > 0 && (
          <p className="mt-1 text-sm text-slate-500">
            No forecast was saved before kickoff for{" "}
            {missing.map((r) => `${r.home_team} v ${r.away_team}`).join(", ")}, so it is listed but not scored.
          </p>
        )}
        <ul className="mt-3 text-xs text-slate-500 space-y-1 list-disc pl-4">
          <li>
            During the tournament the nightly job re-ran every completed match through the model, not just the next
            one, and replaced the numbers on this page. The originals are shown here again; the re-run figures were{" "}
            {rerun.summary.avg_brier_model?.toFixed(3)} and {rerun.summary.n_correct} of {rerun.summary.n_matches}.
          </li>
          <li>
            Timing comes from the project&apos;s commit history. It does not show that every forecast had reached the
            live site before kickoff.
          </li>
          <li>The model was changed during the tournament. Market odds are converted to odds of advancing.</li>
        </ul>
      </div>

      {/* Empty state */}
      {isEmpty ? (
        <div className="py-28 flex flex-col items-center gap-4 text-center">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.2}
            className="w-12 h-12 text-slate-700"
          >
            <circle cx="12" cy="12" r="10" />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 8v4l3 3"
            />
          </svg>
          <div className="space-y-2">
            <p className="text-slate-400 font-medium">Waiting for knockout results</p>
            <p className="text-slate-600 text-sm max-w-sm">
              The model will be graded against the market after each completed
              knockout match. Check back after Round of 32 concludes.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <SummaryCards s={data.summary} />

          {/* Accuracy trend — full width */}
          <BrierTimeline entries={data.entries} />

          {/* Two-column: scatter + biggest calls | match log */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <div className="flex flex-col gap-5">
              <CalibrationScatter entries={data.entries} />
              <BiggestCalls entries={data.entries} />
            </div>
            <div className="flex flex-col">
              <MatchLogTable entries={data.entries} />
            </div>
          </div>

          {/* Value pick track record */}
          <ValuePickScoreboard entries={data.entries} />
        </>
      )}

    </div>
  )
}
