import {
  App,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  normalizePath,
} from "obsidian";
import {
  MilestoneStatus,
  NormalizedMilestone,
  RoadmapReport,
  VaultNoteRecord,
  buildMilestoneRoadmap,
  filterMilestones,
  formatSlackLabel,
  parseCompletedValuesCsv,
  renderMarkdownRoadmap,
  renderOverdueMarkdown,
} from "./core";

export interface BasesMilestoneRoadmapSettings {
  startProperty: string;
  dueProperty: string;
  statusProperty: string;
  groupProperty: string;
  completedValuesCsv: string;
  atRiskDays: number;
  includeCompleted: boolean;
  exportPath: string;
  folderFilter: string;
}

const DEFAULT_SETTINGS: BasesMilestoneRoadmapSettings = {
  startProperty: "start_date",
  dueProperty: "due_date",
  statusProperty: "status",
  groupProperty: "project",
  completedValuesCsv: "done, completed, shipped, closed",
  atRiskDays: 3,
  includeCompleted: true,
  exportPath: "Milestone Roadmap.md",
  folderFilter: "",
};

const MAX_MODAL_ROWS = 200;

export default class BasesMilestoneRoadmapPlugin extends Plugin {
  settings: BasesMilestoneRoadmapSettings = { ...DEFAULT_SETTINGS };

  onunload(): void {
    super.onunload();
  }

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addCommand({
      id: "open-milestone-roadmap",
      name: "Open milestone roadmap",
      callback: () => {
        const report = this.buildVaultReport();
        new MilestoneRoadmapModal(this.app, this, report).open();
      },
    });

    this.addCommand({
      id: "export-milestone-roadmap",
      name: "Export milestone roadmap to Markdown",
      callback: async () => {
        await this.exportRoadmapToMarkdown();
      },
    });

    this.addCommand({
      id: "insert-overdue-milestones",
      name: "Insert overdue milestones into active note",
      callback: async () => {
        await this.insertOverdueIntoActiveNote();
      },
    });

    this.addSettingTab(new BasesMilestoneRoadmapSettingTab(this.app, this));
  }

  async loadSettings(): Promise<void> {
    const loaded = (await this.loadData()) as Partial<BasesMilestoneRoadmapSettings> | null;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...(loaded ?? {}),
    };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  collectVaultNotes(): VaultNoteRecord[] {
    const files = this.app.vault.getMarkdownFiles();
    const normalizedFolder = this.settings.folderFilter.trim().replace(/^\/+|\/+$/g, "");
    const folderPrefix = normalizedFolder.length > 0 ? `${normalizedFolder}/` : "";
    const records: VaultNoteRecord[] = [];

    for (const file of files) {
      if (folderPrefix.length > 0 && !file.path.startsWith(folderPrefix)) {
        continue;
      }
      const cache = this.app.metadataCache.getFileCache(file);
      const frontmatter = cache?.frontmatter
        ? (cache.frontmatter as Record<string, unknown>)
        : null;

      records.push({
        path: file.path,
        title: file.basename,
        frontmatter,
      });
    }

    return records;
  }

  buildVaultReport(): RoadmapReport {
    const notes = this.collectVaultNotes();
    return buildMilestoneRoadmap(notes, {
      startProperty: this.settings.startProperty.trim() || DEFAULT_SETTINGS.startProperty,
      dueProperty: this.settings.dueProperty.trim() || DEFAULT_SETTINGS.dueProperty,
      statusProperty: this.settings.statusProperty.trim() || DEFAULT_SETTINGS.statusProperty,
      groupProperty: this.settings.groupProperty.trim() || DEFAULT_SETTINGS.groupProperty,
      completedValues: parseCompletedValuesCsv(this.settings.completedValuesCsv),
      atRiskDays: Math.max(0, Math.floor(this.settings.atRiskDays)),
      includeCompleted: this.settings.includeCompleted,
    });
  }

  async exportRoadmapToMarkdown(existingReport?: RoadmapReport): Promise<void> {
    const report = existingReport ?? this.buildVaultReport();
    const markdown = renderMarkdownRoadmap(report, {
      title: "Milestone Roadmap",
    });

    const rawPath = this.settings.exportPath.trim() || DEFAULT_SETTINGS.exportPath;
    const targetPath = normalizePath(
      rawPath.endsWith(".md") ? rawPath : `${rawPath}.md`
    );

    const existing = this.app.vault.getAbstractFileByPath(targetPath);
    if (existing instanceof TFile) {
      await this.app.vault.process(existing, () => markdown);
    } else {
      await this.app.vault.create(targetPath, markdown);
    }

    new Notice(`Exported ${report.counts.total} milestones to ${targetPath}.`);
  }

  async insertOverdueIntoActiveNote(): Promise<void> {
    const activeFile = this.app.workspace.getActiveFile();
    if (!activeFile) {
      new Notice("Open a Markdown note before inserting overdue milestones.");
      return;
    }

    const report = this.buildVaultReport();
    const section = renderOverdueMarkdown(report);

    await this.app.vault.process(activeFile, (current) => {
      const separator = current.endsWith("\n") || current.length === 0 ? "\n" : "\n\n";
      return `${current}${separator}${section}`;
    });

    const urgentCount = report.counts.overdue + report.counts.atRisk;
    new Notice(`Inserted ${urgentCount} urgent milestones into ${activeFile.basename}.`);
  }
}

class MilestoneRoadmapModal extends Modal {
  private readonly plugin: BasesMilestoneRoadmapPlugin;
  private readonly report: RoadmapReport;
  private statusFilter: MilestoneStatus | "all" = "all";
  private groupFilter = "all";
  private searchQuery = "";
  private listContainerEl: HTMLElement | null = null;

  constructor(
    app: App,
    plugin: BasesMilestoneRoadmapPlugin,
    report: RoadmapReport
  ) {
    super(app);
    this.plugin = plugin;
    this.report = report;
  }

  onOpen(): void {
    const { contentEl, modalEl } = this;
    contentEl.empty();
    modalEl.addClass("bmr-modal");

    const headerEl = contentEl.createDiv({ cls: "bmr-header" });
    headerEl.createEl("h2", { text: "Milestone roadmap" });
    const windowLabel =
      this.report.timelineStartIso && this.report.timelineEndIso
        ? `${this.report.timelineStartIso} to ${this.report.timelineEndIso}`
        : "No scheduled dates";
    headerEl.createSpan({
      cls: "bmr-subtitle",
      text: `Reference date: ${this.report.referenceDate} · ${windowLabel}`,
    });

    this.renderSummaryCards(contentEl);
    this.renderToolbar(contentEl);
    this.renderTimelineAxis(contentEl);

    this.listContainerEl = contentEl.createDiv({ cls: "bmr-list" });
    this.renderMilestoneRows();

    if (this.report.issues.length > 0) {
      contentEl.createDiv({
        cls: "bmr-issues",
        text: `${this.report.issues.length} date normalization notes detected across scanned files.`,
      });
    }
  }

  onClose(): void {
    this.contentEl.empty();
    this.listContainerEl = null;
  }

  private renderSummaryCards(parentEl: HTMLElement): void {
    const summaryEl = parentEl.createDiv({ cls: "bmr-summary" });
    const stats: Array<{ label: string; value: number; modifier?: string }> = [
      { label: "Total", value: this.report.counts.total },
      { label: "Overdue", value: this.report.counts.overdue, modifier: "bmr-stat-card--overdue" },
      { label: "At risk", value: this.report.counts.atRisk, modifier: "bmr-stat-card--at-risk" },
      { label: "On track", value: this.report.counts.onTrack },
      { label: "Upcoming", value: this.report.counts.upcoming },
      { label: "Completed", value: this.report.counts.completed, modifier: "bmr-stat-card--completed" },
    ];

    for (const stat of stats) {
      const cardCls = stat.modifier
        ? `bmr-stat-card ${stat.modifier}`
        : "bmr-stat-card";
      const cardEl = summaryEl.createDiv({ cls: cardCls });
      cardEl.createSpan({ cls: "bmr-stat-label", text: stat.label });
      cardEl.createSpan({ cls: "bmr-stat-value", text: String(stat.value) });
    }
  }

  private renderToolbar(parentEl: HTMLElement): void {
    const controlsEl = parentEl.createDiv({ cls: "bmr-controls" });

    const statusSelect = controlsEl.createEl("select", {
      cls: "dropdown bmr-control-select",
    });
    const statusOptions: Array<[MilestoneStatus | "all", string]> = [
      ["all", "All statuses"],
      ["overdue", "Overdue"],
      ["at-risk", "At risk"],
      ["on-track", "On track"],
      ["upcoming", "Upcoming"],
      ["completed", "Completed"],
    ];
    for (const [value, label] of statusOptions) {
      statusSelect.createEl("option", { value, text: label });
    }
    statusSelect.value = this.statusFilter;
    statusSelect.addEventListener("change", () => {
      this.statusFilter = statusSelect.value as MilestoneStatus | "all";
      this.renderMilestoneRows();
    });

    const groupSelect = controlsEl.createEl("select", {
      cls: "dropdown bmr-control-select",
    });
    groupSelect.createEl("option", { value: "all", text: "All groups" });
    for (const groupSummary of this.report.groups) {
      groupSelect.createEl("option", {
        value: groupSummary.group,
        text: `${groupSummary.group} (${groupSummary.total})`,
      });
    }
    groupSelect.value = this.groupFilter;
    groupSelect.addEventListener("change", () => {
      this.groupFilter = groupSelect.value;
      this.renderMilestoneRows();
    });

    const searchInput = controlsEl.createEl("input", {
      type: "search",
      cls: "bmr-control-input",
      placeholder: "Filter milestones by title or path...",
    });
    searchInput.addEventListener("input", () => {
      this.searchQuery = searchInput.value;
      this.renderMilestoneRows();
    });

    const exportBtn = controlsEl.createEl("button", {
      text: "Export Markdown",
      cls: "mod-cta",
    });
    exportBtn.addEventListener("click", () => {
      void this.plugin.exportRoadmapToMarkdown(this.report);
    });
  }

  private renderTimelineAxis(parentEl: HTMLElement): void {
    if (!this.report.timelineStartIso || !this.report.timelineEndIso) {
      return;
    }
    const axisEl = parentEl.createDiv({ cls: "bmr-timeline-axis" });
    axisEl.createSpan({ text: this.report.timelineStartIso });
    axisEl.createSpan({ text: `Today: ${this.report.referenceDate}` });
    axisEl.createSpan({ text: this.report.timelineEndIso });
  }

  private renderMilestoneRows(): void {
    if (!this.listContainerEl) {
      return;
    }
    this.listContainerEl.empty();

    const filtered = filterMilestones(this.report.milestones, {
      status: this.statusFilter,
      group: this.groupFilter,
      query: this.searchQuery,
    });

    if (filtered.length === 0) {
      this.listContainerEl.createDiv({
        cls: "bmr-empty",
        text: "No milestones match the current filters.",
      });
      return;
    }

    const visible = filtered.slice(0, MAX_MODAL_ROWS);
    for (const item of visible) {
      this.renderSingleRow(this.listContainerEl, item);
    }

    if (filtered.length > MAX_MODAL_ROWS) {
      this.listContainerEl.createDiv({
        cls: "bmr-issues",
        text: `Showing first ${MAX_MODAL_ROWS} of ${filtered.length} matching milestones. Narrow your filters to inspect more.`,
      });
    }
  }

  private renderSingleRow(
    containerEl: HTMLElement,
    item: NormalizedMilestone
  ): void {
    const rowEl = containerEl.createDiv({ cls: "bmr-row" });
    const topEl = rowEl.createDiv({ cls: "bmr-row-top" });

    const titleWrapEl = topEl.createDiv({ cls: "bmr-row-title-wrap" });
    const openBtn = titleWrapEl.createEl("button", {
      cls: "bmr-row-link",
      text: item.title,
    });
    openBtn.addEventListener("click", () => {
      void this.app.workspace.openLinkText(item.path, "");
      this.close();
    });
    titleWrapEl.createSpan({ cls: "bmr-group-badge", text: item.group });

    const metaEl = topEl.createDiv({ cls: "bmr-row-meta" });
    metaEl.createSpan({ text: `${item.startIso} -> ${item.dueIso}` });
    metaEl.createSpan({
      cls: `bmr-slack-pill bmr-slack-pill--${item.status}`,
      text: formatSlackLabel(item.slackDays, item.status),
    });

    const trackEl = rowEl.createDiv({ cls: "bmr-track" });
    const barEl = trackEl.createDiv({
      cls: `bmr-bar bmr-bar--${item.status}`,
    });
    barEl.setCssProps({
      "--bmr-bar-left": `${item.barStartPct}%`,
      "--bmr-bar-width": `${item.barWidthPct}%`,
    });

    if (this.report.todayMarkerPct !== null) {
      const todayEl = trackEl.createDiv({ cls: "bmr-today-line" });
      todayEl.setCssProps({
        "--bmr-today-left": `${this.report.todayMarkerPct}%`,
      });
    }
  }
}

class BasesMilestoneRoadmapSettingTab extends PluginSettingTab {
  private readonly plugin: BasesMilestoneRoadmapPlugin;

  constructor(app: App, plugin: BasesMilestoneRoadmapPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl)
      .setName('Docs and companion starter vaults')
      .setDesc('Offline guides, free Bases Lite vault, and starter templates at https://voidvera.com/starter-vaults/ .');


    new Setting(containerEl)
      .setName("Start date property")
      .setDesc("Frontmatter property name used for milestone start dates.")
      .addText((text) =>
        text
          .setPlaceholder("start_date")
          .setValue(this.plugin.settings.startProperty)
          .onChange(async (value) => {
            this.plugin.settings.startProperty = value.trim() || DEFAULT_SETTINGS.startProperty;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Due date property")
      .setDesc("Frontmatter property name used for milestone due dates.")
      .addText((text) =>
        text
          .setPlaceholder("due_date")
          .setValue(this.plugin.settings.dueProperty)
          .onChange(async (value) => {
            this.plugin.settings.dueProperty = value.trim() || DEFAULT_SETTINGS.dueProperty;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Status property")
      .setDesc("Frontmatter property name used to identify finished milestones.")
      .addText((text) =>
        text
          .setPlaceholder("status")
          .setValue(this.plugin.settings.statusProperty)
          .onChange(async (value) => {
            this.plugin.settings.statusProperty = value.trim() || DEFAULT_SETTINGS.statusProperty;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Group property")
      .setDesc("Frontmatter property name used to group milestones by project.")
      .addText((text) =>
        text
          .setPlaceholder("project")
          .setValue(this.plugin.settings.groupProperty)
          .onChange(async (value) => {
            this.plugin.settings.groupProperty = value.trim() || DEFAULT_SETTINGS.groupProperty;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Completed status values")
      .setDesc("Comma-separated status values treated as completed.")
      .addText((text) =>
        text
          .setPlaceholder("done, completed, shipped, closed")
          .setValue(this.plugin.settings.completedValuesCsv)
          .onChange(async (value) => {
            this.plugin.settings.completedValuesCsv = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("At-risk threshold (days)")
      .setDesc("Mark active milestones as at risk when remaining slack is within this many days.")
      .addText((text) =>
        text
          .setPlaceholder("3")
          .setValue(String(this.plugin.settings.atRiskDays))
          .onChange(async (value) => {
            const parsed = Number.parseInt(value, 10);
            if (!Number.isNaN(parsed) && parsed >= 0) {
              this.plugin.settings.atRiskDays = parsed;
              await this.plugin.saveSettings();
            }
          })
      );

    new Setting(containerEl)
      .setName("Include completed milestones")
      .setDesc("Show completed milestones in the roadmap modal and Markdown exports.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.includeCompleted)
          .onChange(async (value) => {
            this.plugin.settings.includeCompleted = value;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Export note path")
      .setDesc("Vault path written when exporting the Markdown roadmap.")
      .addText((text) =>
        text
          .setPlaceholder("Milestone Roadmap.md")
          .setValue(this.plugin.settings.exportPath)
          .onChange(async (value) => {
            this.plugin.settings.exportPath = value.trim() || DEFAULT_SETTINGS.exportPath;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Folder filter")
      .setDesc("Optional folder path prefix to restrict which notes are scanned.")
      .addText((text) =>
        text
          .setPlaceholder("Projects/2026")
          .setValue(this.plugin.settings.folderFilter)
          .onChange(async (value) => {
            this.plugin.settings.folderFilter = value.trim();
            await this.plugin.saveSettings();
          })
      );
  }
}
