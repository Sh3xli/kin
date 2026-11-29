"""A stand-in for the Garmin Connect client, for testing the sync without accounts.

It answers the same methods with responses shaped like Garmin's (GMT epoch
milliseconds, *Local timestamps, -1/-2 stress codes, sleepLevels, ...), so the
whole pipeline from raw response to app screen can be checked end to end.
"""
from __future__ import annotations

import math
import random
from datetime import date, datetime, timedelta, timezone


def _iso(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.0")


class DemoGarmin:
    def __init__(self, pid: str, tz):
        self.pid, self.tz = pid, tz
        self.base = {"a": (56, 58, 9400, 30), "b": (60, 49, 10400, 36)}[pid]  # rhr, hrv, steps, stress

    def _day(self, day: str):
        d = date.fromisoformat(day)
        mid_local = datetime(d.year, d.month, d.day, tzinfo=self.tz)
        off = int(mid_local.utcoffset().total_seconds() * 1000)
        mid_gmt = int(mid_local.timestamp() * 1000)
        now = datetime.now(self.tz)
        upto = 1440 if d < now.date() else now.hour * 60 + now.minute
        r = random.Random(f"{self.pid}{day}")
        bed = -60 + r.randint(-40, 50)
        wake = bed + r.randint(400, 520)
        work = (17 * 60 + r.randint(0, 90), r.randint(30, 60)) if r.random() < 0.6 else None
        return d, mid_gmt, off, upto, r, bed, wake, work

    # ---- the methods kin_sync calls
    def get_stats(self, day):
        d, mid, off, upto, r, bed, wake, work = self._day(day)
        steps = int(self.base[2] * (0.6 + r.random() * 0.7) * min(1, upto / 1200))
        return {
            "calendarDate": day, "wellnessStartTimeGmt": _iso(mid), "wellnessStartTimeLocal": _iso(mid + off),
            "totalSteps": steps, "dailyStepGoal": 9000 if self.pid == "a" else 10000, "totalDistanceMeters": steps * 0.72,
            "activeKilocalories": int(steps * 0.04), "bmrKilocalories": int(1390 * upto / 1440),
            "totalKilocalories": int(steps * 0.04 + 1390 * upto / 1440), "restingHeartRate": self.base[0] + r.randint(-2, 2),
            "averageStressLevel": self.base[3] + r.randint(-6, 8), "restStressDuration": 420 * 60, "lowStressDuration": 300 * 60,
            "mediumStressDuration": 110 * 60, "highStressDuration": 20 * 60, "bodyBatteryChargedValue": r.randint(40, 70),
            "bodyBatteryDrainedValue": r.randint(20, 60), "bodyBatteryAtWakeTime": r.randint(60, 95),
            "moderateIntensityMinutes": r.randint(0, 30), "vigorousIntensityMinutes": r.choice([0, 0, 12, 25]),
            "intensityMinutesGoal": 150,
        }

    def get_heart_rates(self, day):
        d, mid, off, upto, r, bed, wake, work = self._day(day)
        vals = []
        for m in range(0, upto, 2):
            asleep = m < wake
            hr = self.base[0] + (2 if asleep else 18 + 8 * math.sin(m / 180))
            if work and work[0] <= m < work[0] + work[1]:
                hr = 145
            vals.append([mid + m * 60000, int(hr + r.randint(-4, 4))])
        return {"restingHeartRate": self.base[0], "heartRateValues": vals}

    def get_stress_data(self, day):
        d, mid, off, upto, r, bed, wake, work = self._day(day)
        vals = []
        for m in range(0, upto, 3):
            if m < wake:
                v = -1 if r.random() < 0.3 else r.randint(5, 20)
            elif work and work[0] <= m < work[0] + work[1]:
                v = -2
            else:
                v = max(0, int(self.base[3] + 15 * math.sin(m / 70) + r.randint(-12, 12)))
            vals.append([mid + m * 60000, v])
        return {"avgStressLevel": self.base[3], "stressValuesArray": vals}

    def get_body_battery(self, start, end=None):
        d, mid, off, upto, r, bed, wake, work = self._day(start)
        lvl, vals = 25.0, []
        for m in range(0, upto, 3):
            lvl += 0.2 if m < wake else -0.08
            vals.append([mid + m * 60000, int(max(5, min(100, lvl)))])
        return [{"date": start, "charged": 60, "drained": 40, "bodyBatteryValuesArray": vals}]

    def get_sleep_data(self, day):
        d, mid, off, upto, r, bed, wake, work = self._day(day)
        levels, t = [], bed
        while t < wake:
            for lv, ln in ((1, 30), (0, r.randint(10, 35)), (1, 25), (2, r.randint(10, 30)), (3, r.choice([0, 0, 4]))):
                if ln == 0 or t >= wake:
                    continue
                e = min(wake, t + ln)
                levels.append({"startGMT": _iso(mid + t * 60000), "endGMT": _iso(mid + e * 60000), "activityLevel": float(lv)})
                t = e
        secs = {0: 0, 1: 0, 2: 0, 3: 0}
        for lv in levels:
            secs[int(lv["activityLevel"])] += (datetime.fromisoformat(lv["endGMT"]) - datetime.fromisoformat(lv["startGMT"])).seconds
        return {
            "dailySleepDTO": {
                "calendarDate": day, "sleepTimeSeconds": secs[0] + secs[1] + secs[2], "deepSleepSeconds": secs[0],
                "lightSleepSeconds": secs[1], "remSleepSeconds": secs[2], "awakeSleepSeconds": secs[3],
                "sleepStartTimestampGMT": mid + bed * 60000, "sleepEndTimestampGMT": mid + wake * 60000,
                "sleepStartTimestampLocal": mid + off + bed * 60000, "sleepEndTimestampLocal": mid + off + wake * 60000,
                "averageSpO2Value": 95 + r.randint(0, 3), "lowestSpO2Value": 89 + r.randint(0, 3),
                "averageRespirationValue": round(13.5 + r.random() * 2, 1),
                "sleepScores": {"overall": {"value": r.randint(58, 92), "qualifierKey": "GOOD"}},
            },
            "sleepLevels": levels, "restingHeartRate": self.base[0], "avgSkinTempDeviationC": round(r.uniform(-0.5, 0.5), 1),
        }

    def get_hrv_data(self, day):
        r = random.Random(f"hrv{self.pid}{day}")
        night = self.base[1] + r.randint(-9, 9)
        return {"hrvSummary": {"lastNightAvg": night, "status": "BALANCED" if abs(night - self.base[1]) < 8 else "UNBALANCED",
                               "baseline": {"balancedLow": self.base[1] - 8, "balancedUpper": self.base[1] + 9}}}

    def get_steps_data(self, day):
        d, mid, off, upto, r, bed, wake, work = self._day(day)
        return [{"startGMT": _iso(mid + m * 60000), "endGMT": _iso(mid + (m + 15) * 60000),
                 "steps": 0 if m < wake else r.randint(0, 260)} for m in range(0, upto - 14, 15)]

    def get_spo2_data(self, day):
        return {"averageSpO2": 96, "lowestSpO2": 90}

    def get_respiration_data(self, day):
        return {"avgSleepRespirationValue": 14.2, "avgWakingRespirationValue": 15.1}

    def get_activities_by_date(self, start, end=None):
        out, d = [], date.fromisoformat(start)
        while d <= date.fromisoformat(end or start):
            _, mid, off, upto, r, bed, wake, work = self._day(d.isoformat())
            if work and work[0] + work[1] <= upto:
                local = datetime.fromtimestamp((mid + off) / 1000, timezone.utc) + timedelta(minutes=work[0])
                out.append({"activityName": "Evening run", "startTimeLocal": local.strftime("%Y-%m-%d %H:%M:%S"),
                            "activityType": {"typeKey": r.choice(["running", "walking", "strength_training", "cycling"])},
                            "duration": work[1] * 60.0, "averageHR": 142, "maxHR": 168, "calories": work[1] * 9})
            d += timedelta(days=1)
        return out
