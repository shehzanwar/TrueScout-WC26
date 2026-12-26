import type { SavedNarrative } from "@/lib/server-data"

export default function TacticalAnalysis({ report }: { report: SavedNarrative }) {
  const date = report.generated_at
    ? new Date(report.generated_at).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
      <h2 className="text-sm font-semibold text-slate-100 uppercase tracking-wider">Scouting report</h2>
      <p className="text-xs text-slate-500 mt-0.5 mb-4">
        Written by AI during the tournament{date ? `, ${date}` : ""}. Its figures can differ from the final ones on
        this page.
      </p>
      <div className="space-y-3">
        {report.narrative
          .split("\n\n")
          .filter(Boolean)
          .map((para, i) => (
            <p key={i} className="text-sm text-slate-300 leading-relaxed">
              {para.trim()}
            </p>
          ))}
      </div>
    </div>
  )
}
