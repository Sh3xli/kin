"""Turn raw Garmin Connect responses for one day into the shape the Kin app draws.

Everything here is pure: give it the raw responses, get back a plain dict.
Garmin leaves fields out when the band wasn't worn, so every value may be None
and the app shows a dash for it.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from statistics import mean
from typing import Any

SLOTS = 96  # 15-minute slots in a day
# Garmin sleepLevels activityLevel -> Kin stage code (0 awake, 1 REM, 2 light, 3 deep)
STAGE = {0: 3, 1: 2, 2: 1, 3: 0}
KINDS = {
    "running": "Run", "treadmill_running": "Run", "trail_running": "Run", "track_running": "Run",
    "walking": "Walk", "casual_walking": "Walk", "speed_walking": "Walk", "hiking": "Hike",
    "cycling": "Cycling", "indoor_cycling": "Cycling", "road_biking": "Cycling", "mountain_biking": "Cycling",
    "strength_training": "Strength", "yoga": "Yoga", "pilates": "Pilates", "lap_swimming": "Swim",
    "open_water_swimming": "Swim", "elliptical": "Elliptical", "indoor_cardio": "Cardio", "hiit": "HIIT",
}


def pick(d: Any, *keys: str) -> Any:
    """First present, non-None value among keys (dotted paths allowed)."""
    if not isinstance(d, dict):
        return None
    for k in keys:
        cur: Any = d
        for part in k.split("."):
            cur = cur.get(part) if isinstance(cur, dict) else None
            if cur is None:
                break
        if cur is not None:
            return cur
    return None


def _num(x: Any) -> float | None:
    try:
        return None if x is None else float(x)
    except (TypeError, ValueError):
        return None


def _int(x: Any) -> int | None:
    v = _num(x)
    return None if v is None else int(round(v))


def parse_gmt(s: Any) -> int | None:
    """'2026-11-29T05:30:00.0' (GMT) or epoch ms -> epoch ms."""
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return int(s)
    try:
        txt = str(s).replace("Z", "").split(".")[0].replace(" ", "T")
        return int(datetime.fromisoformat(txt).replace(tzinfo=timezone.utc).timestamp() * 1000)
    except ValueError:
        return None


def local_midnight_as_utc_ms(day: str) -> int:
    """Local midnight written as if it were UTC (how Garmin's *Local timestamps work)."""
    return int(datetime.fromisoformat(day).replace(tzinfo=timezone.utc).timestamp() * 1000)


def offset_ms(stats: dict | None, fallback_ms: int) -> int:
    """Local minus GMT for this day, from the wellness window when Garmin gives it."""
    loc, gmt = parse_gmt(pick(stats, "wellnessStartTimeLocal")), parse_gmt(pick(stats, "wellnessStartTimeGmt"))
    return loc - gmt if loc is not None and gmt is not None else fallback_ms


class Clock:
    """Converts Garmin timestamps to minutes after this day's local midnight."""

    def __init__(self, day: str, off_ms: int):
        self.mid_local = local_midnight_as_utc_ms(day)
        self.mid_gmt = self.mid_local - off_ms

    def from_gmt(self, ts: Any) -> float | None:
        ms = parse_gmt(ts)
        return None if ms is None else (ms - self.mid_gmt) / 60000

    def from_local(self, ts: Any) -> float | None:
        ms = parse_gmt(ts)
        return None if ms is None else (ms - self.mid_local) / 60000


def bin_series(points: list[tuple[float | None, float | None]], how: str = "mean") -> list[int | None]:
    buckets: list[list[float]] = [[] for _ in range(SLOTS)]
    for minute, value in points:
        if minute is None or value is None or not (0 <= minute < 1440):
            continue
        buckets[int(minute // 15)].append(value)
    out: list[int | None] = []
    for b in buckets:
        if not b:
            out.append(None)
        elif how == "last":
            out.append(int(round(b[-1])))
        else:
            out.append(int(round(mean(b))))
    return out


def _stress_points(stress: dict | None, clk: Clock) -> list[tuple[float | None, float | None]]:
    arr = pick(stress, "stressValuesArray") or []
    return [(clk.from_gmt(p[0]), p[1]) for p in arr if isinstance(p, (list, tuple)) and len(p) >= 2]


def _battery_points(bb: Any, stress: dict | None, clk: Clock) -> list[tuple[float | None, float | None]]:
    arr: list = []
    if isinstance(bb, list) and bb and isinstance(bb[0], dict):
        arr = bb[0].get("bodyBatteryValuesArray") or []
    if not arr:
        arr = pick(stress, "bodyBatteryValuesArray") or []
    pts = []
    for p in arr:
        if not isinstance(p, (list, tuple)) or len(p) < 2:
            continue
        # either [ts, level] or [ts, status, level, version]
        level = p[2] if len(p) >= 3 and isinstance(p[1], str) else p[1]
        pts.append((clk.from_gmt(p[0]), _num(level)))
    return pts


def normalize_day(day: str, raw: dict[str, Any], fallback_offset_ms: int = 0) -> dict[str, Any]:
    stats = raw.get("stats") or {}
    clk = Clock(day, offset_ms(stats, fallback_offset_ms))

    # ---- sleep (the night that ended this morning)
    sleep = raw.get("sleep") or {}
    dto = pick(sleep, "dailySleepDTO") or {}
    bed = clk.from_local(pick(dto, "sleepStartTimestampLocal"))
    wake = clk.from_local(pick(dto, "sleepEndTimestampLocal"))
    if bed is None:
        bed = clk.from_gmt(pick(dto, "sleepStartTimestampGMT"))
    if wake is None:
        wake = clk.from_gmt(pick(dto, "sleepEndTimestampGMT"))
    segs = []
    for lv in pick(sleep, "sleepLevels") or []:
        b, e, a = clk.from_gmt(lv.get("startGMT")), clk.from_gmt(lv.get("endGMT")), _num(lv.get("activityLevel"))
        if b is None or e is None or a is None or e <= b:
            continue
        s = STAGE.get(int(round(a)), 2)
        if segs and segs[-1]["s"] == s and abs(segs[-1]["e"] - b) < 0.5:
            segs[-1]["e"] = round(e, 1)
        else:
            segs.append({"s": s, "b": round(b, 1), "e": round(e, 1)})
    mins = lambda k: None if pick(dto, k) is None else round(_num(pick(dto, k)) / 60)  # noqa: E731
    stages = {"awake": mins("awakeSleepSeconds"), "rem": mins("remSleepSeconds"),
              "light": mins("lightSleepSeconds"), "deep": mins("deepSleepSeconds")}
    asleep = mins("sleepTimeSeconds")
    in_bed = round(wake - bed) if bed is not None and wake is not None else None
    sleep_hr = [_num(x.get("value")) for x in (pick(sleep, "sleepHeartRate") or []) if isinstance(x, dict)]
    sleep_hr = [x for x in sleep_hr if x]

    # ---- heart rate
    hr_raw = raw.get("hr") or {}
    hr_series = bin_series([(clk.from_gmt(p[0]), p[1]) for p in (pick(hr_raw, "heartRateValues") or [])
                            if isinstance(p, (list, tuple)) and len(p) >= 2])
    hr_valid = [v for v in hr_series if v is not None]
    hr_ts = [parse_gmt(p[0]) for p in (pick(hr_raw, "heartRateValues") or [])
             if isinstance(p, (list, tuple)) and len(p) >= 2 and p[1] is not None]
    # when the band last handed data to Garmin (its own upload time, else its newest heart-rate reading)
    sent = parse_gmt(pick(stats, "lastSyncTimestampGMT")) or max([t for t in hr_ts if t] or [0]) or None
    if not sleep_hr and bed is not None and wake is not None:
        sleep_hr = [v for i, v in enumerate(hr_series) if v is not None and max(bed, 0) <= i * 15 < wake]

    # ---- stress: Garmin uses -1 (not enough data) and -2 (moving too much)
    stress_raw = raw.get("stress") or {}
    st_series = bin_series([(m, v) for m, v in _stress_points(stress_raw, clk) if v is not None and v >= 0])
    neg = bin_series([(m, v) for m, v in _stress_points(stress_raw, clk) if v is not None and v < 0], "last")
    for i in range(SLOTS):
        if st_series[i] is None and neg[i] is not None:
            asleep_here = bed is not None and wake is not None and bed <= i * 15 < wake
            st_series[i] = -1 if asleep_here else (-2 if neg[i] == -2 else None)
    sec_min = lambda k: None if pick(stats, k) is None else round(_num(pick(stats, k)) / 60)  # noqa: E731

    # ---- body battery
    bb = raw.get("bb")
    en_series = bin_series(_battery_points(bb, stress_raw, clk), "last")
    en_valid = [v for v in en_series if v is not None]
    bb0 = bb[0] if isinstance(bb, list) and bb and isinstance(bb[0], dict) else {}
    wake_lvl = _int(pick(stats, "bodyBatteryAtWakeTime"))
    if wake_lvl is None and wake is not None and 0 <= wake < 1440:
        wake_lvl = en_series[int(wake // 15)]

    # ---- steps by hour
    hourly: list[int | None] = [None] * 24
    for it in raw.get("steps") or []:
        m = clk.from_gmt(it.get("startGMT"))
        if m is None or not (0 <= m < 1440) or it.get("steps") is None:
            continue
        h = int(m // 60)
        hourly[h] = (hourly[h] or 0) + int(it["steps"])

    # ---- activity: the longest one that started today
    workout = None
    acts = [a for a in (raw.get("activities") or []) if str(a.get("startTimeLocal", "")).startswith(day)]
    if acts:
        a = max(acts, key=lambda x: _num(x.get("duration")) or 0)
        start = clk.from_local(a.get("startTimeLocal"))
        dur = round((_num(a.get("duration")) or 0) / 60)
        type_key = pick(a, "activityType.typeKey") or ""
        lo, hi = int(max(0, (start or 0) - 30) // 15), int(min(1439, (start or 0) + dur + 30) // 15) + 1
        workout = {
            "kind": KINDS.get(type_key, type_key.replace("_", " ").title() or (a.get("activityName") or "Activity")),
            "start": None if start is None else round(start), "dur": dur, "cal": _int(a.get("calories")),
            "hr": {"avg": _int(a.get("averageHR")), "max": _int(a.get("maxHR")), "series": hr_series[lo:hi]},
        }

    hrv = pick(raw.get("hrv"), "hrvSummary") or {}
    status = pick(hrv, "status")
    moderate = _int(pick(stats, "moderateIntensityMinutes"))
    vigorous = _int(pick(stats, "vigorousIntensityMinutes"))
    dist = _num(pick(stats, "totalDistanceMeters"))
    spo2, resp = raw.get("spo2") or {}, raw.get("resp") or {}

    return {
        "steps": {"total": _int(pick(stats, "totalSteps")), "goal": _int(pick(stats, "dailyStepGoal")),
                  "hourly": hourly, "km": None if dist is None else round(dist / 1000, 1)},
        "hr": {"series": hr_series,
               "resting": _int(pick(stats, "restingHeartRate") or pick(hr_raw, "restingHeartRate") or pick(sleep, "restingHeartRate")),
               "min": _int(pick(stats, "minHeartRate") or pick(hr_raw, "minHeartRate")) or (min(hr_valid) if hr_valid else None),
               "max": _int(pick(stats, "maxHeartRate") or pick(hr_raw, "maxHeartRate")) or (max(hr_valid) if hr_valid else None),
               "now": hr_valid[-1] if hr_valid else None},
        "stress": {"series": st_series, "avg": _int(pick(stats, "averageStressLevel") or pick(stress_raw, "avgStressLevel")),
                   "buckets": {"rest": sec_min("restStressDuration") or 0, "low": sec_min("lowStressDuration") or 0,
                               "med": sec_min("mediumStressDuration") or 0, "high": sec_min("highStressDuration") or 0}},
        "energy": {"series": en_series, "now": _int(pick(stats, "bodyBatteryMostRecentValue")) or (en_valid[-1] if en_valid else None),
                   "high": _int(pick(stats, "bodyBatteryHighestValue")) or (max(en_valid) if en_valid else None),
                   "low": _int(pick(stats, "bodyBatteryLowestValue")) or (min(en_valid) if en_valid else None),
                   "charged": _int(pick(stats, "bodyBatteryChargedValue") or pick(bb0, "charged")),
                   "drained": _int(pick(stats, "bodyBatteryDrainedValue") or pick(bb0, "drained")),
                   "wake": wake_lvl},
        "sleep": {"score": _int(pick(dto, "sleepScores.overall.value")), "bed": None if bed is None else round(bed),
                  "wake": None if wake is None else round(wake), "inBed": in_bed, "asleep": asleep,
                  "segs": segs, "stages": stages, "avgHr": round(mean(sleep_hr)) if sleep_hr else None},
        "hrv": {"night": _int(pick(hrv, "lastNightAvg")), "low": _int(pick(hrv, "baseline.balancedLow")),
                "high": _int(pick(hrv, "baseline.balancedUpper")),
                "status": None if not status or status == "NONE" else str(status).replace("_", " ").title()},
        "spo2": {"avg": _int(pick(dto, "averageSpO2Value", "avgSpO2") or pick(spo2, "averageSpO2") or pick(stats, "averageSpo2")),
                 "low": _int(pick(dto, "lowestSpO2Value") or pick(spo2, "lowestSpO2") or pick(stats, "lowestSpo2"))},
        "resp": {"avg": _num(pick(dto, "averageRespirationValue") or pick(resp, "avgSleepRespirationValue", "avgWakingRespirationValue"))},
        "skin": {"dev": _num(pick(sleep, "avgSkinTempDeviationC") or pick(dto, "avgSkinTempDeviationC", "skinTempDeviationC"))},
        "cal": {"active": _int(pick(stats, "activeKilocalories")), "rest": _int(pick(stats, "bmrKilocalories")),
                "total": _int(pick(stats, "totalKilocalories"))},
        "im": {"moderate": moderate, "vigorous": vigorous,
               "today": None if moderate is None and vigorous is None else (moderate or 0) + 2 * (vigorous or 0),
               "goal": _int(pick(stats, "intensityMinutesGoal")) or 150, "week": None},
        "workout": workout,
        "sent": sent,
    }


def fill_weeks(days: dict[str, dict]) -> None:
    """Intensity minutes add up Monday to the given day."""
    for k, d in days.items():
        dt = date.fromisoformat(k)
        total, any_value = 0, False
        for back in range(dt.weekday() + 1):
            other = days.get(date.fromordinal(dt.toordinal() - back).isoformat())
            if other and other["im"]["today"] is not None:
                total += other["im"]["today"]
                any_value = True
        d["im"]["week"] = total if any_value else None
