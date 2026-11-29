"""Pull both bands from Garmin Connect and write the locked data file the app reads.

Run by GitHub Actions every 30 minutes (see .github/workflows/kin.yml), or by hand:

    KIN_PASSCODE=... KIN_TOKEN_KEY=... KIN_TZ=Asia/Dubai python sync/kin_sync.py
    python sync/kin_sync.py --demo          # stand-in Garmin, no accounts needed

Each run fetches today, re-checks yesterday in the early morning (when late
sleep and stats settle) or if it's missing, and fills a few missing older days,
so history builds up without hammering Garmin. Everything is merged into
data/kin.enc.json.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from garmin_map import fill_weeks, normalize_day  # noqa: E402
from vault import open_tokens, seal, seal_tokens, unseal  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "kin.enc.json"
TOKENS = ROOT / "sync" / "tokens"
PEOPLE = ("a", "b")
KEEP_DAYS = 60      # history kept in the file
BACKFILL_DAYS = 35  # how far back to fill gaps
MAX_NEW_DAYS = 6    # missing older days fetched per run
SETTLE_HOURS = 4    # before this local hour, yesterday is fetched again
PAUSE = 0.4         # seconds between Garmin calls
RECHECK_HOURS = 20  # an empty recent day is asked for again after this long
RECHECK_DAYS = 14   # ...if it's within this many days of today


def log(msg: str) -> None:
    print(f"[kin] {msg}", flush=True)


def step_output(name: str, value: str) -> None:
    """Tell the GitHub workflow something (no-op when run by hand)."""
    path = os.environ.get("GITHUB_OUTPUT")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(f"{name}={value}\n")


def fetch_day(api, day: str) -> dict:
    calls = {
        "stats": lambda: api.get_stats(day),
        "hr": lambda: api.get_heart_rates(day),
        "stress": lambda: api.get_stress_data(day),
        "bb": lambda: api.get_body_battery(day, day),
        "sleep": lambda: api.get_sleep_data(day),
        "hrv": lambda: api.get_hrv_data(day),
        "steps": lambda: api.get_steps_data(day),
        "spo2": lambda: api.get_spo2_data(day),
        "resp": lambda: api.get_respiration_data(day),
    }
    raw = {}
    for name, fn in calls.items():
        try:
            raw[name] = fn()
        except Exception as e:  # one missing endpoint shouldn't lose the whole day
            log(f"  {day} {name}: {type(e).__name__}")
            raw[name] = None
        time.sleep(PAUSE)
    return raw


def login(pid: str, token_key: str):
    from garminconnect import Garmin

    tokens = open_tokens((TOKENS / f"{pid}.enc").read_bytes(), token_key)
    api = Garmin()
    api.login(tokenstore=tokens)
    return api


def save_tokens(pid: str, api, token_key: str) -> None:
    dumps = getattr(api.client, "dumps", None)
    if dumps:  # Garmin rotates refresh tokens, so keep the newest
        (TOKENS / f"{pid}.enc").write_bytes(seal_tokens(dumps(), token_key))


def has_band_data(v: dict) -> bool:
    return bool((v.get("steps") or {}).get("total") or (v.get("hr") or {}).get("resting")
                or (v.get("sleep") or {}).get("asleep"))


def dates_to_fetch(today: date, have: dict, hour: int, now_utc: datetime | None = None) -> list[str]:
    """Today always; yesterday early in the morning; then missing days, newest first.
    A stored day with no band data counts as missing too (Garmin may not have had it
    yet, or a fetch came back empty), but recent ones only once every RECHECK_HOURS."""
    now_utc = now_utc or datetime.now(timezone.utc)

    def needs(k: str) -> bool:
        v = have.get(k)
        if v is None:
            return True
        if has_band_data(v):
            return False
        checked = v.get("checked")
        if not checked:
            return True
        age_days = (today - date.fromisoformat(k)).days
        age_h = (now_utc - datetime.fromisoformat(checked)).total_seconds() / 3600
        return age_days <= RECHECK_DAYS and age_h >= RECHECK_HOURS

    yesterday = (today - timedelta(days=1)).isoformat()
    want = [today.isoformat()]
    if hour < SETTLE_HOURS or needs(yesterday):
        want.append(yesterday)
    older = [(today - timedelta(days=i)).isoformat() for i in range(2, BACKFILL_DAYS)]
    want += [d for d in older if needs(d)][:MAX_NEW_DAYS]
    return want


def sync_person(pid, api, prev_days: dict, today: date, fallback_off_ms: int, raw_dir: Path | None, hour: int = 0) -> dict:
    days = dict(prev_days)
    todo = dates_to_fetch(today, prev_days, hour)
    try:
        acts = api.get_activities_by_date(min(todo), max(todo)) or []
    except Exception as e:
        log(f"  activities: {type(e).__name__}")
        acts = []
    for d in todo:
        raw = fetch_day(api, d)
        raw["activities"] = acts
        if raw_dir:
            (raw_dir / f"{pid}-{d}.json").write_text(json.dumps(raw, indent=1, default=str))
        days[d] = normalize_day(d, raw, fallback_off_ms)
        days[d]["checked"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    worn = sorted(k for k, v in days.items() if (v.get("steps") or {}).get("total") or (v.get("hr") or {}).get("resting"))
    log(f"  {pid}: fetched {len(todo)} days, {len(days)} on file, {len(worn)} with band data"
        + (f" (earliest {worn[0]})" if worn else ""))
    # last two weeks at a glance, oldest first: S = steps, h = heart rate only, . = nothing, _ = not fetched
    strip = ""
    for i in range(13, -1, -1):
        v = days.get((today - timedelta(days=i)).isoformat())
        strip += "_" if v is None else "S" if (v.get("steps") or {}).get("total") else "h" if (v.get("hr") or {}).get("resting") else "."
    log(f"  {pid}: last 14 days {strip}")
    return days


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true", help="use a stand-in Garmin instead of real accounts")
    ap.add_argument("--raw", type=Path, help="also save raw Garmin responses here (local debugging only; never commit)")
    args = ap.parse_args()

    if not args.demo and not any((TOKENS / f"{pid}.enc").exists() for pid in PEOPLE):
        log("No bands connected yet. Run sync/setup_login.py a (and b), then upload sync/tokens.")
        return 0
    passcode = os.environ.get("KIN_PASSCODE") or ("demo" if args.demo else None)
    token_key = os.environ.get("KIN_TOKEN_KEY")
    if not passcode:
        log("KIN_PASSCODE is not set.")
        return 2
    tz = ZoneInfo(os.environ.get("KIN_TZ") or "UTC")
    now = datetime.now(tz)
    today = now.date()
    fallback_off_ms = int(now.utcoffset().total_seconds() * 1000)
    if args.raw:
        args.raw.mkdir(parents=True, exist_ok=True)

    previous: dict = {"people": {}}
    if OUT.exists():
        try:
            previous = unseal(json.loads(OUT.read_text()), passcode)
        except Exception:
            log("Existing data file couldn't be opened with this passcode; starting fresh.")

    # GitHub's own schedule is only a backup for the outside timer: skip if a sync just ran
    within = os.environ.get("KIN_SKIP_IF_SYNCED_WITHIN")
    if within and previous.get("synced"):
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(previous["synced"])).total_seconds() / 60
        if age < float(within):
            log(f"Last sync was {age:.0f} min ago, so this backup run has nothing to do.")
            step_output("skipped", "true")
            return 0

    people, failures = {}, []
    for pid in PEOPLE:
        prev = previous.get("people", {}).get(pid, {})
        entry = {"days": prev.get("days", {}), "synced": prev.get("synced"), "sent": prev.get("sent"),
                 "error": None, "connected": True}
        try:
            if args.demo:
                from demo_garmin import DemoGarmin
                api = DemoGarmin(pid, tz)
            elif not (TOKENS / f"{pid}.enc").exists():
                entry["connected"] = False
                people[pid] = entry
                log(f"  {pid}: not connected yet (run sync/setup_login.py {pid})")
                continue
            else:
                if not token_key:
                    raise RuntimeError("KIN_TOKEN_KEY is not set")
                api = login(pid, token_key)
            entry["days"] = sync_person(pid, api, entry["days"], today, fallback_off_ms, args.raw, now.hour)
            if not args.demo:
                save_tokens(pid, api, token_key)
            entry["synced"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
            sent = max([d.get("sent") or 0 for d in entry["days"].values()] + [entry["sent"] or 0])
            entry["sent"] = sent or None
        except Exception as e:
            msg = f"{type(e).__name__}: {e}"[:200]
            log(f"  {pid}: failed, keeping earlier data. {msg}")
            entry["error"] = "Garmin sign-in expired. Run setup_login.py again." if "auth" in msg.lower() or "401" in msg else "Sync failed; will retry next hour."
            failures.append(pid)
        cutoff = (today - timedelta(days=KEEP_DAYS)).isoformat()
        entry["days"] = {k: v for k, v in entry["days"].items() if k >= cutoff}
        fill_weeks(entry["days"])
        people[pid] = entry

    payload = {"v": 1, "synced": datetime.now(timezone.utc).isoformat(timespec="seconds"), "tz": str(tz), "people": people}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(seal(payload, passcode)))
    log(f"wrote {OUT.relative_to(ROOT)}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
