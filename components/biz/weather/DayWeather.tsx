import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun } from "lucide-react";
import { Badge, type Tone } from "@/components/ui";
import { describeCode, type DayForecast, type DayRisk, type Risk } from "@/lib/biz/weather";

const ICON = { sun: Sun, part: CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning } as const;
export const RISK_TONE: Record<Risk, Tone> = { ok: "green", caution: "amber", stop: "red" };
export const RISK_LABEL: Record<Risk, string> = { ok: "Good to go", caution: "Caution", stop: "Weather stop" };

export function RiskBadge({ level }: { level: Risk }) {
  return <Badge tone={RISK_TONE[level]}>{RISK_LABEL[level]}</Badge>;
}

/** Icon + "Rain · 6.2 mm (80%) · gusts 42 mph" for one day. */
export function DayWeather({ day }: { day: DayForecast | null }) {
  if (!day) return <span className="text-sm text-mute">No forecast yet</span>;
  const d = describeCode(day.code);
  const Icon = ICON[d.kind];
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm">
      <Icon aria-hidden className="size-4 shrink-0 text-mute" />
      <span>{d.label}</span>
      <span className="tabular text-mute">· {day.rainMm.toFixed(1)} mm ({Math.round(day.rainProb)}%) · gusts {Math.round(day.gustMph)} mph</span>
    </span>
  );
}

/** Forecast line with the risk badge and the reason underneath when it isn't a good day. */
export function DayRiskLine({ day, risk }: { day: DayForecast | null; risk: DayRisk | null }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <DayWeather day={day} />
        {risk && <RiskBadge level={risk.level} />}
      </div>
      {risk && risk.level !== "ok" && <p className={`mt-0.5 text-xs ${risk.level === "stop" ? "text-bad" : "text-warn"}`}>{risk.reason}</p>}
    </div>
  );
}
