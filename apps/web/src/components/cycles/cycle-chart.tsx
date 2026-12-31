"use client";

import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import type { BurndownDay } from "@/lib/cycles";
import { startOfDay } from "@/lib/date-utils";

function dayName(date: number): string {
  const day = new Date(date);
  return `${day.toLocaleDateString("en-US", { weekday: "short" })} ${day.getDate()}`;
}

/** Issues left, day by day, against an even pace. Nothing where no day has a count. */
export function CycleChart({ days, now }: { days: BurndownDay[]; now: number }) {
  if (!days.some((d) => d.left !== undefined)) return null;
  return (
    <>
      <ChartContainer aria-hidden config={{}} className="aspect-auto h-[250px] w-full">
        <Plot days={days} today={startOfDay(now)} />
      </ChartContainer>
      <ul className="sr-only">
        {days.map((d) => d.left !== undefined && <li key={d.date}>{`${dayName(d.date)}: ${d.left} left`}</li>)}
      </ul>
    </>
  );
}

const NAME_WIDTH = 56; // px a day's name takes, with room around it
const RIGHT = 74; // px for "Even pace" after the last day

/** ChartContainer gives it its size. */
function Plot({ days, today, width = 0, height }: { days: BurndownDay[]; today: number; width?: number; height?: number }) {
  const last = days.findLast((d) => d.left !== undefined)!;
  const paceEnd = days.findLast((d) => d.pace !== undefined);

  // Four even steps from zero to at least the most there was.
  const step = Math.max(1, Math.ceil(Math.max(...days.map((d) => Math.max(d.left ?? 0, d.pace ?? 0))) / 4));
  // As many days as fit get a name. Today always does, and the ones it would touch give way.
  const every = Math.max(1, Math.ceil((days.length * NAME_WIDTH) / Math.max(1, width - RIGHT)));
  const todayAt = days.findIndex((d) => d.date === today);
  const named = days.filter((_, i) => i === todayAt || (i % every === 0 && (todayAt === -1 || Math.abs(i - todayAt) >= every)));

  return (
    <ComposedChart data={days} width={width} height={height} margin={{ top: 12, right: RIGHT, bottom: 0, left: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis
        dataKey="date"
        ticks={named.map((d) => d.date)}
        interval={0}
        tickLine={false}
        axisLine={false}
        height={32}
        tick={({ x, y, payload }) => <DayTick x={x} y={y} date={payload.value} isToday={payload.value === today} />}
      />
      <YAxis
        ticks={[0, 1, 2, 3, 4].map((i) => i * step)}
        domain={[0, step * 4]}
        allowDecimals={false}
        tickLine={false}
        axisLine={false}
        width={28}
      />
      <ChartTooltip
        cursor={{ stroke: "var(--input)" }}
        isAnimationActive={false}
        content={({ active, payload }) => active && payload?.[0] && <DayTip day={payload[0].payload} />}
      />
      <Area
        type="linear"
        dataKey="left"
        connectNulls
        stroke="var(--information)"
        strokeWidth={2}
        fill="var(--lozenge-inprogress-bg)"
        fillOpacity={0.7}
        activeDot={false}
        isAnimationActive={false}
      />
      <Line
        type="linear"
        dataKey="pace"
        stroke="var(--muted-foreground)"
        strokeWidth={1.5}
        strokeDasharray="6 4"
        dot={false}
        activeDot={false}
        isAnimationActive={false}
      />
      {paceEnd && (
        <ReferenceDot
          x={paceEnd.date}
          y={paceEnd.pace}
          r={0}
          label={{ value: "Even pace", position: "right", offset: 12, fill: "var(--muted-foreground)", fontSize: 12 }}
        />
      )}
      <ReferenceDot
        x={last.date}
        y={last.left}
        r={5}
        fill="var(--information)"
        stroke="var(--background)"
        strokeWidth={2}
        isFront
        label={{ value: `${last.left} left`, position: "insideBottomLeft", offset: 14, fill: "var(--foreground)", fontSize: 13, fontWeight: 600 }}
      />
    </ComposedChart>
  );
}

function DayTick({ x, y, date, isToday }: { x: number; y: number; date: number; isToday: boolean }) {
  if (!isToday) {
    return (
      <text x={x} y={y + 10} textAnchor="middle" fontSize={12}>
        {dayName(date)}
      </text>
    );
  }
  return (
    <g>
      <rect x={x - 24} y={y - 4} width={48} height={20} rx={4} fill="var(--primary)" />
      <text x={x} y={y + 10} textAnchor="middle" fontSize={12} fontWeight={600} style={{ fill: "var(--primary-foreground)" }}>
        Today
      </text>
    </g>
  );
}

function DayTip({ day }: { day: BurndownDay }) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-overlay">
      <p className="font-semibold">{dayName(day.date)}</p>
      {day.left !== undefined && <p>{day.left} left</p>}
      {day.pace !== undefined && <p className="text-muted-foreground">Even pace: {Math.round(day.pace)}</p>}
    </div>
  );
}
