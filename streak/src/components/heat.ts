import type { DayLevel } from "../lib/types";

/** Fill classes per heatmap level (design spec §6). Empty levels keep the
 *  surface base so cells read as cells at every zoom. */
export function levelFill(level: DayLevel): string {
  switch (level) {
    case "missed":
      return "bg-heat-red";
    case "grey":
      return "bg-heat-grey";
    case "green1":
      return "bg-heat-1";
    case "green2":
      return "bg-heat-2";
    case "green3":
      return "bg-heat-3";
    case "green4":
      return "bg-heat-4";
    case "pre_tracking":
    case "future":
    case "today_open":
      return "bg-surface";
  }
}

/** Raw hex for non-class contexts (swatches, timeline blocks). */
export function levelHex(level: DayLevel): string {
  switch (level) {
    case "missed":
      return "#8E1519";
    case "grey":
      return "#3D444D";
    case "green1":
      return "#0E4429";
    case "green2":
      return "#006D32";
    case "green3":
      return "#26A641";
    case "green4":
      return "#39D353";
    default:
      return "#161B22";
  }
}
