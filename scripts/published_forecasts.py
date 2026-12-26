"""
Rebuild the forecasts that were saved BEFORE each World Cup knockout kickoff.

The track record in brier.json is re-scored by the nightly job after matches are
played. This script instead reads every committed version of matchups.json and
keeps, per knockout match, the last model probability committed strictly before
kickoff.

    python scripts/published_forecasts.py      # needs full git history + duckdb

Kickoff times come from the ESPN and Sofascore Bronze files (the earlier of the
two if they differ). The commit time stands in for publication time. A match
with no export before kickoff is listed with null values and never filled in.

Output: frontend/public/data/published_forecasts.json
"""
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from etl.utils.team_aliases import normalize  # noqa: E402

DATA = "frontend/public/data"
OUT = ROOT / DATA / "published_forecasts.json"


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, check=True, capture_output=True, encoding="utf-8"
    ).stdout


def utc(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def iso(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


def name(team: str) -> str:
    return normalize(team) or team


def bronze(source: str, table: str) -> str:
    return f"read_parquet('{(ROOT / 'data/bronze' / source / table).as_posix()}/*.parquet', union_by_name=true)"


def kickoffs(matches: list[dict]) -> dict[str, datetime]:
    db = duckdb.connect()
    espn: dict[str, datetime] = {}
    # Ordered by fetch time, so the latest fetch of an event wins.
    for event_id, start in db.execute(
        f"SELECT CAST(event_id AS VARCHAR), start_time_utc FROM {bronze('espn', 'matches')} "
        "WHERE start_time_utc IS NOT NULL ORDER BY fetched_at"
    ).fetchall():
        espn[event_id] = utc(start)

    sofa: dict[frozenset, list[datetime]] = {}
    for home, away, stamp in db.execute(
        f"SELECT home_team_name, away_team_name, start_timestamp FROM {bronze('sofascore', 'events')} "
        "WHERE start_timestamp IS NOT NULL"
    ).fetchall():
        key = frozenset({name(home), name(away)})
        sofa.setdefault(key, []).append(datetime.fromtimestamp(stamp, timezone.utc))

    result = {}
    for m in matches:
        event_id = m["event_id"]
        found = [espn[event_id]] if event_id in espn else []
        # Same two teams within a day of the ESPN time (excludes group meetings).
        for start in sofa.get(frozenset({m["home_team"], m["away_team"]}), []):
            if not found or abs((start - espn[event_id]).total_seconds()) < 86_400:
                found.append(start)
        if not found:
            sys.exit(f"No kickoff time for event {event_id}")
        if max(found) != min(found):
            print(f"kickoff differs for {event_id}: {[iso(t) for t in found]} (using earliest)")
        result[event_id] = min(found)
    return result


def snapshots():
    """Every committed matchups.json as (commit, commit time, data), oldest first."""
    log = git("log", "--format=%H|%cI", "--", f"{DATA}/matchups.json").split()
    parsed = [(sha, utc(when)) for sha, when in (line.split("|") for line in log)]
    for sha, when in sorted(parsed, key=lambda item: item[1]):
        try:
            yield sha, when, json.loads(git("show", f"{sha}:{DATA}/matchups.json"))
        except (subprocess.CalledProcessError, json.JSONDecodeError):
            print(f"unreadable matchups.json at {sha[:7]}, skipped")


def main() -> None:
    graded = json.loads((ROOT / DATA / "brier.json").read_text(encoding="utf-8"))["entries"]
    starts = kickoffs(graded)
    saved: dict[str, dict] = {}

    for sha, when, data in snapshots():
        for block in data.values():
            for match in block.get("matches", []):
                event_id = match["event_id"]
                home, away = match["home"], match["away"]
                prob = home.get("model_advance_prob")
                if event_id not in starts or when >= starts[event_id]:
                    continue
                if match.get("is_completed") or prob is None or not 0 < prob < 1:
                    continue
                saved[event_id] = {
                    "published_at": iso(when),
                    "commit": sha[:7],
                    "teams": {name(home["name"]), name(away["name"])},
                    "home": name(home["name"]),
                    "probability": prob,
                    "market_probability": home.get("market_advance_prob"),
                }

    rows = []
    for m in graded:
        event_id = m["event_id"]
        entry = saved.get(event_id)
        if entry and entry["teams"] != {m["home_team"], m["away_team"]}:
            print(f"team mismatch for {event_id}: saved {entry['teams']}, dropped")
            entry = None
        # Probabilities are for home_team (as in brier.json) advancing.
        flip = bool(entry) and entry["home"] != m["home_team"]

        def side(value):
            return None if value is None else round(1 - value, 4) if flip else value

        rows.append({
            "event_id": event_id,
            "round": m["round"],
            "home_team": m["home_team"],
            "away_team": m["away_team"],
            "kickoff": iso(starts[event_id]),
            "published_at": entry and entry["published_at"],
            "commit": entry and entry["commit"],
            "probability": side(entry["probability"]) if entry else None,
            "market_probability": side(entry["market_probability"]) if entry else None,
            "result": m["advanced_team"],
        })

    OUT.write_text(json.dumps({"matches": rows}, indent=1) + "\n", encoding="utf-8")

    have = [r for r in rows if r["probability"] is not None]
    print(f"{len(have)} of {len(rows)} matches have a forecast saved before kickoff")
    for r in rows:
        if r["probability"] is None:
            print(f"  none saved: {r['event_id']} {r['home_team']} v {r['away_team']} {r['kickoff']}")

    def brier(items, key):
        return sum((r[key] - (r["result"] == r["home_team"])) ** 2 for r in items) / len(items)

    def right(items, key):
        return sum((r[key] >= 0.5) == (r["result"] == r["home_team"]) for r in items)

    both = [r for r in have if r["market_probability"] is not None]
    print(f"model  brier {brier(have, 'probability'):.4f}  favourites {right(have, 'probability')}/{len(have)}")
    print(f"same {len(both)} matches: model {brier(both, 'probability'):.4f} ({right(both, 'probability')}) "
          f"market {brier(both, 'market_probability'):.4f} ({right(both, 'market_probability')})")
    gaps = sorted(
        (utc(r["kickoff"]) - utc(r["published_at"])).total_seconds() / 3600 for r in have
    )
    print(f"hours before kickoff: min {gaps[0]:.2f}, median {gaps[len(gaps) // 2]:.1f}, max {gaps[-1]:.1f}")


if __name__ == "__main__":
    main()
