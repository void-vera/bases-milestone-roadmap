import { describe, expect, it } from "vitest";
import {
  VaultNoteRecord,
  buildMilestoneRoadmap,
  classifyMilestoneStatus,
  dayToIsoDate,
  extractFrontmatterSimple,
  filterMilestones,
  formatSlackLabel,
  parseCompletedValuesCsv,
  parseIsoDateToDay,
  renderAsciiBar,
  renderMarkdownRoadmap,
  renderOverdueMarkdown,
} from "../src/core";

describe("parseIsoDateToDay and dayToIsoDate", () => {
  it("parses ISO dates, timestamps, slash dates, and Date instances", () => {
    const d1 = parseIsoDateToDay("2026-07-01");
    const d2 = parseIsoDateToDay("2026-07-01T14:30:00Z");
    const d3 = parseIsoDateToDay("2026/07/01");
    const d4 = parseIsoDateToDay("\"2026-07-01\"");
    const d5 = parseIsoDateToDay(new Date("2026-07-01T00:00:00Z"));

    expect(d1).not.toBeNull();
    expect(d2).toBe(d1);
    expect(d3).toBe(d1);
    expect(d4).toBe(d1);
    expect(d5).toBe(d1);
    expect(dayToIsoDate(d1!)).toBe("2026-07-01");
  });

  it("handles leap years and rejects invalid calendar dates", () => {
    const leap = parseIsoDateToDay("2024-02-29");
    expect(leap).not.toBeNull();
    expect(dayToIsoDate(leap!)).toBe("2024-02-29");

    expect(parseIsoDateToDay("2025-02-29")).toBeNull();
    expect(parseIsoDateToDay("2026-13-01")).toBeNull();
    expect(parseIsoDateToDay("2026-04-31")).toBeNull();
    expect(parseIsoDateToDay("not-a-date")).toBeNull();
    expect(parseIsoDateToDay("")).toBeNull();
    expect(parseIsoDateToDay(null)).toBeNull();
    expect(parseIsoDateToDay(undefined)).toBeNull();
    expect(parseIsoDateToDay(42)).toBeNull();
  });
});

describe("extractFrontmatterSimple", () => {
  it("extracts key-value pairs from CRLF and LF frontmatter and ignores comments", () => {
    const raw = [
      "---",
      "# project metadata",
      "project: \"Core Platform\"",
      "start_date: 2026-08-01",
      "due_date: \x272026-08-15\x27",
      "status: active",
      "---",
      "# Heading",
    ].join("\r\n");

    const fm = extractFrontmatterSimple(raw);
    expect(fm).not.toBeNull();
    expect(fm?.project).toBe("Core Platform");
    expect(fm?.start_date).toBe("2026-08-01");
    expect(fm?.due_date).toBe("2026-08-15");
    expect(fm?.status).toBe("active");
  });

  it("returns null for missing or unclosed frontmatter", () => {
    expect(extractFrontmatterSimple("# Plain markdown note")).toBeNull();
    expect(extractFrontmatterSimple("---\nproject: Unclosed\n")).toBeNull();
    expect(extractFrontmatterSimple("---\n# only comment\n---\n")).toBeNull();
  });
});

describe("classifyMilestoneStatus and formatSlackLabel", () => {
  it("classifies completed, overdue, at-risk, upcoming, and on-track states", () => {
    const ref = parseIsoDateToDay("2026-07-10")!;
    const startPast = parseIsoDateToDay("2026-07-01")!;
    const startFuture = parseIsoDateToDay("2026-07-15")!;

    expect(classifyMilestoneStatus(startPast, ref - 2, ref, true, 3)).toBe("completed");
    expect(classifyMilestoneStatus(startPast, ref - 1, ref, false, 3)).toBe("overdue");
    expect(classifyMilestoneStatus(startPast, ref + 2, ref, false, 3)).toBe("at-risk");
    expect(classifyMilestoneStatus(startPast, ref + 3, ref, false, 3)).toBe("at-risk");
    expect(classifyMilestoneStatus(startPast, ref + 10, ref, false, 3)).toBe("on-track");
    expect(classifyMilestoneStatus(startFuture, ref + 20, ref, false, 3)).toBe("upcoming");
  });

  it("formats readable slack labels", () => {
    expect(formatSlackLabel(-4, "overdue")).toBe("4d overdue");
    expect(formatSlackLabel(0, "at-risk")).toBe("Due today");
    expect(formatSlackLabel(6, "on-track")).toBe("6d left");
    expect(formatSlackLabel(-2, "completed")).toBe("Done");
  });

  it("parses comma-separated completed status values", () => {
    expect(parseCompletedValuesCsv(" Done , SHIPPED, , closed ")).toEqual([
      "done",
      "shipped",
      "closed",
    ]);
  });
});

describe("buildMilestoneRoadmap", () => {
  it("handles an empty vault cleanly", () => {
    const report = buildMilestoneRoadmap([], { referenceDate: "2026-07-10" });
    expect(report.referenceDate).toBe("2026-07-10");
    expect(report.milestones).toHaveLength(0);
    expect(report.groups).toHaveLength(0);
    expect(report.timelineStartIso).toBeNull();
    expect(report.timelineEndIso).toBeNull();
    expect(report.todayMarkerPct).toBeNull();
    expect(report.counts.total).toBe(0);
    expect(report.counts.skipped).toBe(0);
  });

  it("computes slack, statuses, bar percentages, and today marker across milestones", () => {
    const notes: VaultNoteRecord[] = [
      {
        path: "Projects/Alpha/Spec.md",
        title: "Write API Spec",
        frontmatter: {
          project: "Alpha",
          start_date: "2026-07-01",
          due_date: "2026-07-05",
          status: "done",
        },
      },
      {
        path: "Projects/Alpha/Backend.md",
        title: "Ship Backend",
        frontmatter: {
          project: "Alpha",
          start_date: "2026-07-02",
          due_date: "2026-07-08",
          status: "in-progress",
        },
      },
      {
        path: "Projects/Beta/QA.md",
        title: "Run QA Pass",
        frontmatter: {
          project: "Beta",
          start_date: "2026-07-08",
          due_date: "2026-07-12",
          status: "active",
        },
      },
      {
        path: "Projects/Beta/Launch.md",
        title: "Public Launch",
        frontmatter: {
          project: "Beta",
          start_date: "2026-07-15",
          due_date: "2026-07-20",
          status: "planned",
        },
      },
    ];

    const report = buildMilestoneRoadmap(notes, {
      referenceDate: "2026-07-10",
      atRiskDays: 3,
    });

    expect(report.timelineStartIso).toBe("2026-07-01");
    expect(report.timelineEndIso).toBe("2026-07-20");
    expect(report.timelineSpanDays).toBe(20);
    expect(report.todayMarkerPct).toBe(45);
    expect(report.counts.total).toBe(4);
    expect(report.counts.completed).toBe(1);
    expect(report.counts.overdue).toBe(1);
    expect(report.counts.atRisk).toBe(1);
    expect(report.counts.upcoming).toBe(1);

    const backend = report.milestones.find((m) => m.title === "Ship Backend");
    expect(backend).toBeDefined();
    expect(backend?.status).toBe("overdue");
    expect(backend?.slackDays).toBe(-2);
    expect(backend?.barStartPct).toBe(5);
    expect(backend?.barWidthPct).toBe(35);

    const alphaGroup = report.groups.find((g) => g.group === "Alpha");
    expect(alphaGroup?.total).toBe(2);
    expect(alphaGroup?.overdue).toBe(1);
    expect(alphaGroup?.minSlackDays).toBe(-2);
  });

  it("handles single-date notes, swapped dates, and malformed YAML dates without throwing", () => {
    const notes: VaultNoteRecord[] = [
      {
        path: "SingleDue.md",
        title: "Single Due",
        frontmatter: { due_date: "2026-07-14" },
      },
      {
        path: "SingleStart.md",
        title: "Single Start",
        frontmatter: { start_date: "2026-07-12" },
      },
      {
        path: "Swapped.md",
        title: "Swapped Range",
        frontmatter: { start_date: "2026-07-20", due_date: "2026-07-10" },
      },
      {
        path: "Malformed.md",
        title: "Broken Dates",
        frontmatter: { start_date: "2026-02-30", due_date: "TBD" },
      },
      {
        path: "RawFallback.md",
        title: "Raw Frontmatter Note",
        frontmatter: null,
        rawContent: "---\nproject: Ops\ndue_date: 2026-07-16\n---\nBody",
      },
    ];

    const report = buildMilestoneRoadmap(notes, { referenceDate: "2026-07-10" });
    expect(report.counts.total).toBe(4);
    expect(report.counts.skipped).toBe(1);
    expect(report.issues.length).toBe(3);

    const swapped = report.milestones.find((m) => m.title === "Swapped Range");
    expect(swapped?.swappedDates).toBe(true);
    expect(swapped?.startIso).toBe("2026-07-10");
    expect(swapped?.dueIso).toBe("2026-07-20");

    const singleDue = report.milestones.find((m) => m.title === "Single Due");
    expect(singleDue?.durationDays).toBe(1);
    expect(singleDue?.group).toBe("Unassigned");
  });

  it("respects includeCompleted = false", () => {
    const notes: VaultNoteRecord[] = [
      {
        path: "Done.md",
        title: "Finished",
        frontmatter: { start_date: "2026-07-01", due_date: "2026-07-05", status: "shipped" },
      },
      {
        path: "Open.md",
        title: "Open Work",
        frontmatter: { start_date: "2026-07-05", due_date: "2026-07-15", status: "active" },
      },
    ];

    const report = buildMilestoneRoadmap(notes, {
      referenceDate: "2026-07-10",
      includeCompleted: false,
    });

    expect(report.counts.total).toBe(1);
    expect(report.counts.skipped).toBe(1);
    expect(report.milestones[0]?.title).toBe("Open Work");
  });

  it("preserves Unicode paths, CJK titles, and accented group names", () => {
    const notes: VaultNoteRecord[] = [
      {
        path: "プロジェクト/計画/リリース準備 🚀.md",
        title: "リリース準備 🚀",
        frontmatter: {
          project: "Café Résumé",
          start_date: "2026-07-08",
          due_date: "2026-07-11",
        },
      },
    ];

    const report = buildMilestoneRoadmap(notes, { referenceDate: "2026-07-10" });
    expect(report.milestones).toHaveLength(1);
    expect(report.milestones[0]?.path).toBe("プロジェクト/計画/リリース準備 🚀.md");
    expect(report.milestones[0]?.group).toBe("Café Résumé");

    const filtered = filterMilestones(report.milestones, { query: "リリース" });
    expect(filtered).toHaveLength(1);
  });
});

describe("filterMilestones", () => {
  it("filters by status, group, and case-insensitive search query", () => {
    const report = buildMilestoneRoadmap(
      [
        {
          path: "a.md",
          title: "Database Migration",
          frontmatter: { project: "Infra", start_date: "2026-07-01", due_date: "2026-07-05" },
        },
        {
          path: "b.md",
          title: "Design Refresh",
          frontmatter: { project: "Web", start_date: "2026-07-05", due_date: "2026-07-25" },
        },
      ],
      { referenceDate: "2026-07-10" }
    );

    expect(filterMilestones(report.milestones, { status: "overdue" })).toHaveLength(1);
    expect(filterMilestones(report.milestones, { group: "Web" })).toHaveLength(1);
    expect(filterMilestones(report.milestones, { query: "MIGRATION" })).toHaveLength(1);
    expect(filterMilestones(report.milestones, { status: "overdue", group: "Web" })).toHaveLength(0);
  });
});

describe("renderAsciiBar, renderMarkdownRoadmap, and renderOverdueMarkdown", () => {
  it("renders status-specific ASCII Gantt bars", () => {
    const start = parseIsoDateToDay("2026-07-01")!;
    expect(renderAsciiBar(start, start + 4, start, 10, 10, "overdue")).toBe("[!!!!!.....]");
    expect(renderAsciiBar(start + 5, start + 9, start, 10, 10, "completed")).toBe("[.....=====]");
    expect(renderAsciiBar(start + 2, start + 3, start, 10, 10, "at-risk")).toBe("[..~~......]");
    expect(renderAsciiBar(start, start + 1, start, 10, 10, "upcoming")).toBe("[++........]");
    expect(renderAsciiBar(start, start + 1, start, 10, 10, "on-track")).toBe("[##........]");
  });

  it("renders complete Markdown roadmap and overdue triage summaries", () => {
    const report = buildMilestoneRoadmap(
      [
        {
          path: "p1.md",
          title: "API | v2",
          frontmatter: { project: "Core", start_date: "2026-07-01", due_date: "2026-07-08" },
        },
        {
          path: "p2.md",
          title: "Docs",
          frontmatter: { project: "Core", start_date: "2026-07-09", due_date: "2026-07-20" },
        },
      ],
      { referenceDate: "2026-07-10" }
    );

    const md = renderMarkdownRoadmap(report, { title: "Q3 Roadmap", barWidth: 12 });
    expect(md).toContain("# Q3 Roadmap");
    expect(md).toContain("## Needs attention");
    expect(md).toContain("API \\| v2");
    expect(md).toContain("2d overdue");
    expect(md).toContain("Legend:");

    const triage = renderOverdueMarkdown(report);
    expect(triage).toContain("[Overdue] **API | v2**");
    expect(triage).not.toContain("**Docs**");
  });

  it("renders clean messages when vault has no urgent or scheduled milestones", () => {
    const emptyReport = buildMilestoneRoadmap([], { referenceDate: "2026-07-10" });
    expect(renderMarkdownRoadmap(emptyReport)).toContain("No milestone notes");
    expect(renderOverdueMarkdown(emptyReport)).toContain("currently on schedule");
  });
});

describe("10,000-note scale benchmark", () => {
  it("processes 10,000 milestone notes accurately within budget", () => {
    const baseDay = parseIsoDateToDay("2026-01-01")!;
    const notes: VaultNoteRecord[] = [];
    for (let i = 0; i < 10_000; i += 1) {
      const start = baseDay + (i % 180);
      const due = start + 5 + (i % 15);
      notes.push({
        path: `Vault/Group-${i % 20}/Milestone-${i}.md`,
        title: `Milestone ${i}`,
        frontmatter: {
          project: `Group-${i % 20}`,
          start_date: dayToIsoDate(start),
          due_date: dayToIsoDate(due),
          status: i % 5 === 0 ? "done" : "active",
        },
      });
    }

    const startedAt = Date.now();
    const report = buildMilestoneRoadmap(notes, { referenceDate: "2026-04-01" });
    const elapsedMs = Date.now() - startedAt;

    expect(report.counts.total).toBe(10_000);
    expect(report.counts.completed).toBe(2_000);
    expect(report.groups).toHaveLength(20);
    expect(report.issues).toHaveLength(0);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
