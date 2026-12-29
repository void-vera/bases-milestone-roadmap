export type MilestoneStatus =
  | "completed"
  | "overdue"
  | "at-risk"
  | "on-track"
  | "upcoming";

export interface RoadmapConfig {
  startProperty: string;
  dueProperty: string;
  statusProperty: string;
  groupProperty: string;
  completedValues: string[];
  atRiskDays: number;
  barWidth: number;
  includeCompleted: boolean;
  referenceDate?: string;
}

export interface VaultNoteRecord {
  path: string;
  title: string;
  frontmatter: Record<string, unknown> | null;
  rawContent?: string;
}

export interface NormalizedMilestone {
  path: string;
  title: string;
  group: string;
  startDay: number;
  dueDay: number;
  startIso: string;
  dueIso: string;
  durationDays: number;
  slackDays: number;
  progressRatio: number;
  barStartPct: number;
  barWidthPct: number;
  status: MilestoneStatus;
  rawStatus: string;
  swappedDates: boolean;
}

export interface MilestoneIssue {
  path: string;
  reason: string;
}

export interface RoadmapGroupSummary {
  group: string;
  total: number;
  completed: number;
  overdue: number;
  atRisk: number;
  onTrack: number;
  upcoming: number;
  minSlackDays: number | null;
}

export interface RoadmapCounts {
  total: number;
  completed: number;
  overdue: number;
  atRisk: number;
  onTrack: number;
  upcoming: number;
  skipped: number;
}

export interface RoadmapReport {
  referenceDate: string;
  referenceDay: number;
  timelineStartIso: string | null;
  timelineEndIso: string | null;
  timelineSpanDays: number;
  todayMarkerPct: number | null;
  milestones: NormalizedMilestone[];
  groups: RoadmapGroupSummary[];
  issues: MilestoneIssue[];
  counts: RoadmapCounts;
}

export interface MilestoneFilter {
  status?: MilestoneStatus | "all";
  group?: string;
  query?: string;
}

export interface MarkdownRenderOptions {
  title?: string;
  barWidth?: number;
  maxRows?: number;
}

const MS_PER_DAY = 86_400_000;
const DATE_PREFIX_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[\sT].*)/;

export const DEFAULT_ROADMAP_CONFIG: RoadmapConfig = {
  startProperty: "start_date",
  dueProperty: "due_date",
  statusProperty: "status",
  groupProperty: "project",
  completedValues: ["done", "completed", "shipped", "closed"],
  atRiskDays: 3,
  barWidth: 24,
  includeCompleted: true,
};

export function parseIsoDateToDay(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }
    const utcMs = Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate()
    );
    return Math.floor(utcMs / MS_PER_DAY);
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = stripOuterQuotes(value.trim());
  if (trimmed.length === 0) {
    return null;
  }

  const match = DATE_PREFIX_RE.exec(trimmed);
  if (!match) {
    return null;
  }

  const yearStr = match[1];
  const monthStr = match[2];
  const dayStr = match[3];
  if (!yearStr || !monthStr || !dayStr) {
    return null;
  }

  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return Math.floor(utcMs / MS_PER_DAY);
}

export function dayToIsoDate(day: number): string {
  const date = new Date(day * MS_PER_DAY);
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${dayOfMonth}`;
}

export function getTodayUtcDay(now: Date = new Date()): number {
  const utcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  return Math.floor(utcMs / MS_PER_DAY);
}

export function stripOuterQuotes(input: string): string {
  if (input.length >= 2) {
    const first = input.charAt(0);
    const last = input.charAt(input.length - 1);
    if ((first === "\"" && last === "\"") || (first === "\x27" && last === "\x27")) {
      return input.slice(1, -1).trim();
    }
  }
  return input;
}

export function extractFrontmatterSimple(
  raw: string
): Record<string, string> | null {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return null;
  }

  const closingIndex = normalized.indexOf("\n---", 4);
  if (closingIndex === -1) {
    return null;
  }

  const block = normalized.slice(4, closingIndex);
  const result: Record<string, string> = {};
  const lines = block.split("\n");

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }
    const colonIdx = trimmed.indexOf(":");
    if (colonIdx <= 0) {
      continue;
    }
    const key = trimmed.slice(0, colonIdx).trim();
    const rawVal = trimmed.slice(colonIdx + 1).trim();
    if (key.length > 0) {
      result[key] = stripOuterQuotes(rawVal);
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

export function normalizeTextField(value: unknown): string {
  if (typeof value === "string") {
    return stripOuterQuotes(value.trim());
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value) && value.length > 0) {
    return normalizeTextField(value[0]);
  }
  return "";
}

export function parseCompletedValuesCsv(csv: string): string[] {
  return csv
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
}

export function classifyMilestoneStatus(
  startDay: number,
  dueDay: number,
  referenceDay: number,
  isCompleted: boolean,
  atRiskDays: number
): MilestoneStatus {
  if (isCompleted) {
    return "completed";
  }
  if (dueDay < referenceDay) {
    return "overdue";
  }
  const safeThreshold = Math.max(0, Math.floor(atRiskDays));
  if (dueDay - referenceDay <= safeThreshold) {
    return "at-risk";
  }
  if (startDay > referenceDay) {
    return "upcoming";
  }
  return "on-track";
}

export function formatSlackLabel(
  slackDays: number,
  status: MilestoneStatus
): string {
  if (status === "completed") {
    return "Done";
  }
  if (slackDays < 0) {
    return `${Math.abs(slackDays)}d overdue`;
  }
  if (slackDays === 0) {
    return "Due today";
  }
  return `${slackDays}d left`;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 100) {
    return 100;
  }
  return Math.round(value * 100) / 100;
}

function hasNonEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  return true;
}

export function buildMilestoneRoadmap(
  notes: readonly VaultNoteRecord[],
  partialConfig?: Partial<RoadmapConfig>
): RoadmapReport {
  const config: RoadmapConfig = {
    ...DEFAULT_ROADMAP_CONFIG,
    ...partialConfig,
    completedValues: (
      partialConfig?.completedValues ?? DEFAULT_ROADMAP_CONFIG.completedValues
    ).map((v) => v.trim().toLowerCase()),
  };

  const parsedRef = config.referenceDate
    ? parseIsoDateToDay(config.referenceDate)
    : null;
  const referenceDay = parsedRef ?? getTodayUtcDay();
  const referenceDate = dayToIsoDate(referenceDay);
  const completedSet = new Set(config.completedValues);

  const rawMilestones: NormalizedMilestone[] = [];
  const issues: MilestoneIssue[] = [];
  let skipped = 0;

  let minDay = Number.POSITIVE_INFINITY;
  let maxDay = Number.NEGATIVE_INFINITY;

  for (const note of notes) {
    const fm =
      note.frontmatter ??
      (note.rawContent ? extractFrontmatterSimple(note.rawContent) : null);

    if (!fm) {
      skipped += 1;
      continue;
    }

    const rawStart = fm[config.startProperty];
    const rawDue = fm[config.dueProperty];
    const hasStartRaw = hasNonEmptyValue(rawStart);
    const hasDueRaw = hasNonEmptyValue(rawDue);

    if (!hasStartRaw && !hasDueRaw) {
      skipped += 1;
      continue;
    }

    const parsedStart = parseIsoDateToDay(rawStart);
    const parsedDue = parseIsoDateToDay(rawDue);

    if (hasStartRaw && parsedStart === null) {
      issues.push({
        path: note.path,
        reason: `Invalid ${config.startProperty} value`,
      });
    }
    if (hasDueRaw && parsedDue === null) {
      issues.push({
        path: note.path,
        reason: `Invalid ${config.dueProperty} value`,
      });
    }

    if (parsedStart === null && parsedDue === null) {
      skipped += 1;
      continue;
    }

    let startDay = parsedStart ?? parsedDue ?? referenceDay;
    let dueDay = parsedDue ?? parsedStart ?? referenceDay;
    let swappedDates = false;

    if (startDay > dueDay) {
      const temp = startDay;
      startDay = dueDay;
      dueDay = temp;
      swappedDates = true;
      issues.push({
        path: note.path,
        reason: `${config.startProperty} is after ${config.dueProperty}; normalized range`,
      });
    }

    const rawStatus = normalizeTextField(fm[config.statusProperty]);
    const isCompleted = completedSet.has(rawStatus.toLowerCase());
    const status = classifyMilestoneStatus(
      startDay,
      dueDay,
      referenceDay,
      isCompleted,
      config.atRiskDays
    );

    if (!config.includeCompleted && status === "completed") {
      skipped += 1;
      continue;
    }

    const groupText = normalizeTextField(fm[config.groupProperty]);
    const group = groupText.length > 0 ? groupText : "Unassigned";
    const durationDays = Math.max(1, dueDay - startDay + 1);
    const slackDays = dueDay - referenceDay;

    let progressRatio = 0;
    if (status === "completed") {
      progressRatio = 1;
    } else if (referenceDay >= dueDay) {
      progressRatio = 1;
    } else if (referenceDay > startDay) {
      progressRatio = Math.min(
        1,
        Math.max(0, (referenceDay - startDay) / durationDays)
      );
    }

    if (startDay < minDay) {
      minDay = startDay;
    }
    if (dueDay > maxDay) {
      maxDay = dueDay;
    }

    rawMilestones.push({
      path: note.path,
      title: note.title.trim().length > 0 ? note.title.trim() : note.path,
      group,
      startDay,
      dueDay,
      startIso: dayToIsoDate(startDay),
      dueIso: dayToIsoDate(dueDay),
      durationDays,
      slackDays,
      progressRatio: Math.round(progressRatio * 1000) / 1000,
      barStartPct: 0,
      barWidthPct: 0,
      status,
      rawStatus,
      swappedDates,
    });
  }

  rawMilestones.sort((a, b) => {
    if (a.startDay !== b.startDay) {
      return a.startDay - b.startDay;
    }
    if (a.dueDay !== b.dueDay) {
      return a.dueDay - b.dueDay;
    }
    return a.title.localeCompare(b.title);
  });

  const hasTimeline =
    rawMilestones.length > 0 &&
    Number.isFinite(minDay) &&
    Number.isFinite(maxDay);
  const timelineSpanDays = hasTimeline ? Math.max(1, maxDay - minDay + 1) : 0;

  let todayMarkerPct: number | null = null;
  if (hasTimeline && referenceDay >= minDay && referenceDay <= maxDay) {
    todayMarkerPct = clampPct(
      ((referenceDay - minDay) / timelineSpanDays) * 100
    );
  }

  const groupMap = new Map<string, RoadmapGroupSummary>();
  const counts: RoadmapCounts = {
    total: rawMilestones.length,
    completed: 0,
    overdue: 0,
    atRisk: 0,
    onTrack: 0,
    upcoming: 0,
    skipped,
  };

  for (const item of rawMilestones) {
    if (hasTimeline) {
      item.barStartPct = clampPct(
        ((item.startDay - minDay) / timelineSpanDays) * 100
      );
      item.barWidthPct = clampPct(
        Math.max(2, (item.durationDays / timelineSpanDays) * 100)
      );
    }

    let summary = groupMap.get(item.group);
    if (!summary) {
      summary = {
        group: item.group,
        total: 0,
        completed: 0,
        overdue: 0,
        atRisk: 0,
        onTrack: 0,
        upcoming: 0,
        minSlackDays: null,
      };
      groupMap.set(item.group, summary);
    }

    summary.total += 1;
    switch (item.status) {
      case "completed":
        counts.completed += 1;
        summary.completed += 1;
        break;
      case "overdue":
        counts.overdue += 1;
        summary.overdue += 1;
        break;
      case "at-risk":
        counts.atRisk += 1;
        summary.atRisk += 1;
        break;
      case "on-track":
        counts.onTrack += 1;
        summary.onTrack += 1;
        break;
      case "upcoming":
        counts.upcoming += 1;
        summary.upcoming += 1;
        break;
    }

    if (item.status !== "completed") {
      if (
        summary.minSlackDays === null ||
        item.slackDays < summary.minSlackDays
      ) {
        summary.minSlackDays = item.slackDays;
      }
    }
  }

  const groups = Array.from(groupMap.values()).sort((a, b) =>
    a.group.localeCompare(b.group)
  );

  return {
    referenceDate,
    referenceDay,
    timelineStartIso: hasTimeline ? dayToIsoDate(minDay) : null,
    timelineEndIso: hasTimeline ? dayToIsoDate(maxDay) : null,
    timelineSpanDays,
    todayMarkerPct,
    milestones: rawMilestones,
    groups,
    issues,
    counts,
  };
}

export function filterMilestones(
  milestones: readonly NormalizedMilestone[],
  filter: MilestoneFilter
): NormalizedMilestone[] {
  const statusFilter = filter.status ?? "all";
  const groupFilter = filter.group?.trim() ?? "";
  const query = filter.query?.trim().toLowerCase() ?? "";

  return milestones.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) {
      return false;
    }
    if (groupFilter.length > 0 && groupFilter !== "all" && item.group !== groupFilter) {
      return false;
    }
    if (query.length > 0) {
      const hay = `${item.title} ${item.group} ${item.path}`.toLowerCase();
      if (!hay.includes(query)) {
        return false;
      }
    }
    return true;
  });
}

export function renderAsciiBar(
  startDay: number,
  dueDay: number,
  timelineStartDay: number,
  timelineSpanDays: number,
  width: number,
  status: MilestoneStatus
): string {
  const safeWidth = Math.max(8, Math.min(60, Math.floor(width)));
  const span = Math.max(1, timelineSpanDays);
  const startPos = Math.floor(
    ((startDay - timelineStartDay) / span) * safeWidth
  );
  const endPos = Math.ceil(
    ((dueDay - timelineStartDay + 1) / span) * safeWidth
  );

  const clampedStart = Math.max(0, Math.min(safeWidth - 1, startPos));
  const clampedEnd = Math.max(
    clampedStart + 1,
    Math.min(safeWidth, endPos)
  );

  let fillChar = "#";
  if (status === "overdue") {
    fillChar = "!";
  } else if (status === "at-risk") {
    fillChar = "~";
  } else if (status === "completed") {
    fillChar = "=";
  } else if (status === "upcoming") {
    fillChar = "+";
  }

  const leftPad = ".".repeat(clampedStart);
  const bar = fillChar.repeat(clampedEnd - clampedStart);
  const rightPad = ".".repeat(safeWidth - clampedEnd);
  return `[${leftPad}${bar}${rightPad}]`;
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function renderMarkdownRoadmap(
  report: RoadmapReport,
  options?: MarkdownRenderOptions
): string {
  const title = options?.title ?? "Milestone Roadmap";
  const barWidth = options?.barWidth ?? DEFAULT_ROADMAP_CONFIG.barWidth;
  const maxRows = options?.maxRows ?? 250;

  const lines: string[] = [];
  lines.push(`# ${title}`);
  lines.push("");
  lines.push(`Generated on ${report.referenceDate}.`);
  lines.push("");

  if (report.milestones.length === 0 || !report.timelineStartIso || !report.timelineEndIso) {
    lines.push("No milestone notes with valid start or due dates were found.");
    return lines.join("\n") + "\n";
  }

  const timelineStartDay = parseIsoDateToDay(report.timelineStartIso) ?? report.referenceDay;

  lines.push("## Summary");
  lines.push("");
  lines.push(
    `- Window: ${report.timelineStartIso} to ${report.timelineEndIso} (${report.timelineSpanDays} days)`
  );
  lines.push(
    `- Milestones: ${report.counts.total} total (${report.counts.overdue} overdue, ${report.counts.atRisk} at risk, ${report.counts.onTrack} on track, ${report.counts.upcoming} upcoming, ${report.counts.completed} completed)`
  );
  lines.push("");

  const urgent = report.milestones.filter(
    (m) => m.status === "overdue" || m.status === "at-risk"
  );
  if (urgent.length > 0) {
    lines.push("## Needs attention");
    lines.push("");
    for (const item of urgent.slice(0, 25)) {
      lines.push(
        `- **${item.title}** (${item.group}) — due ${item.dueIso} (${formatSlackLabel(item.slackDays, item.status)})`
      );
    }
    lines.push("");
  }

  lines.push("## Timeline");
  lines.push("");
  lines.push("| Milestone | Group | Dates | Slack | Timeline |");
  lines.push("| --- | --- | --- | --- | --- |");

  const visible = report.milestones.slice(0, maxRows);
  for (const item of visible) {
    const bar = renderAsciiBar(
      item.startDay,
      item.dueDay,
      timelineStartDay,
      report.timelineSpanDays,
      barWidth,
      item.status
    );
    lines.push(
      `| ${escapeTableCell(item.title)} | ${escapeTableCell(item.group)} | ${item.startIso} to ${item.dueIso} | ${formatSlackLabel(item.slackDays, item.status)} | \`${bar}\` |`
    );
  }

  if (report.milestones.length > maxRows) {
    lines.push("");
    lines.push(
      `Showing ${maxRows} of ${report.milestones.length} milestones.`
    );
  }

  lines.push("");
  lines.push("Legend: `!` overdue, `~` at risk, `#` on track, `+` upcoming, `=` completed.");

  return lines.join("\n") + "\n";
}

export function renderOverdueMarkdown(report: RoadmapReport): string {
  const flagged = report.milestones
    .filter((m) => m.status === "overdue" || m.status === "at-risk")
    .sort((a, b) => a.slackDays - b.slackDays);

  const lines: string[] = [];
  lines.push(`## Overdue and at-risk milestones (${report.referenceDate})`);
  lines.push("");

  if (flagged.length === 0) {
    lines.push("All active milestones are currently on schedule.");
    return lines.join("\n") + "\n";
  }

  for (const item of flagged) {
    const badge = item.status === "overdue" ? "Overdue" : "At risk";
    lines.push(
      `- [${badge}] **${item.title}** (${item.group}) — due ${item.dueIso} (${formatSlackLabel(item.slackDays, item.status)})`
    );
  }

  return lines.join("\n") + "\n";
}
