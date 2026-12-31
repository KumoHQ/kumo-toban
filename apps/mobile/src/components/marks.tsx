import { type StatusMarkKind, statusMarkKind, type WorkflowState, type WorkflowStateType } from "@kumo-toban/backend/convex/lib/statusMark";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { type Palette, useColors } from "@/lib/colors";

const wedges: Partial<Record<StatusMarkKind, string>> = {
  design: "M8 4A4 4 0 0 1 12 8H8Z",
  progress: "M8 4A4 4 0 0 1 8 12Z",
  qa: "M8 4A4 4 0 1 1 4 8H8Z",
};
const statusColors: Record<StatusMarkKind, keyof Palette> = {
  backlog: "text3",
  todo: "text2",
  design: "violet",
  progress: "sky",
  qa: "orange",
  done: "green",
  canceled: "text3",
};

/** A Workflow state as a circle that fills as work moves, the web's StatusMark. Say the state's name beside it: screen readers skip it. */
export function StatusMark({
  kind,
  size = 18,
}: {
  kind: StatusMarkKind;
  size?: number;
}) {
  const colors = useColors();
  const color = colors[statusColors[kind]];
  const wedge = wedges[kind];
  return (
    <Svg aria-hidden width={size} height={size} viewBox="0 0 16 16">
      {kind === "done" ? (
        <>
          <Circle cx={8} cy={8} r={6.5} fill={color} />
          <Path d="M5.2 8.2L7.2 10.2L10.9 6.2" fill="none" stroke={colors.onGreen} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <Circle cx={8} cy={8} r={5.7} fill="none" stroke={color} strokeWidth={1.6} strokeDasharray={kind === "backlog" ? "1.8 1.78" : undefined} />
      )}
      {wedge && <Path d={wedge} fill={color} />}
      {kind === "canceled" && <Rect x={5} y={7.2} width={6} height={1.6} rx={0.8} fill={color} />}
    </Svg>
  );
}

/** The mark of an issue's state. The slim reads give `null` for a state the Team no longer has. */
export const markOf = ({ statusType, statusRole }: { statusType?: WorkflowStateType | null; statusRole?: WorkflowState["role"] }) =>
  statusMarkKind({ type: statusType ?? undefined, role: statusRole });

export type Priority = "urgent" | "high" | "medium" | "low" | "none";

const staff = "M4.5 13.5L13.5 4.5L10.3 1.3";
/** The web's PriorityIcon: a slanted staff that gains strokes; Urgent is a flag, and the only coloured one. */
const priorityMarks: Record<Priority, { color: keyof Palette; path: string }> = {
  urgent: { color: "red", path: "M13.5 4.5L3.5 14.5" },
  high: { color: "text", path: `${staff}M10.7 7.3L7.5 4.1M7.9 10.1L4.7 6.9` },
  medium: { color: "text2", path: `${staff}M10.7 7.3L7.5 4.1` },
  low: { color: "text2", path: staff },
  none: { color: "text3", path: "M4.5 8H11.5" },
};

export function PriorityMark({ priority, size = 16 }: { priority: Priority; size?: number }) {
  const colors = useColors();
  const { color, path } = priorityMarks[priority];
  const stroke = { stroke: colors[color], strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <Svg aria-hidden width={size} height={size} viewBox="0 0 16 16" fill="none">
      {priority === "urgent" && <Path d="M13.5 4.5L6.8 2L8.8 9.2L13.5 4.5Z" fill={colors.red} {...stroke} />}
      <Path d={path} {...stroke} />
    </Svg>
  );
}
