const assert = require("node:assert/strict");
const Module = require("node:module");
const test = require("node:test");

class MockTFile {}
const originalLoad = Module._load;
Module._load = function mockObsidian(request, parent, isMain) {
  if (request === "obsidian") {
    class Plugin {}
    class ItemView {}
    class PluginSettingTab {}
    class Setting {}
    const TFile = MockTFile;
    class Notice {}
    return { Plugin, ItemView, PluginSettingTab, Setting, TFile, Notice };
  }
  return originalLoad(request, parent, isMain);
};
const RadarPlugin = require("../main.js");
Module._load = originalLoad;
const {
  DEFAULT_SETTINGS,
  normalizeSettings,
  inspectConfiguredFolders,
  buildHealthSummary,
  startsWithAnyFolder
} = RadarPlugin.__test;

test("new installations use the current Vault taxonomy", () => {
  assert.deepEqual(DEFAULT_SETTINGS.includedFolders, ["08_Projects", "03_Knowledge", "06_Contacts"]);
  assert.deepEqual(DEFAULT_SETTINGS.projectFolders, ["08_Projects"]);
  assert.equal(startsWithAnyFolder("03_Knowledge/Test.md", DEFAULT_SETTINGS.includedFolders), true);
  assert.equal(startsWithAnyFolder("02_Knowledge/Test.md", DEFAULT_SETTINGS.includedFolders), false);
});

test("explicit historical settings remain untouched", () => {
  const historical = ["08_Projects", "02_Knowledge", "CRM"];
  const settings = normalizeSettings({ includedFolders: historical, projectFolders: ["06_Projects"] });
  assert.deepEqual(settings.includedFolders, historical);
  assert.deepEqual(settings.projectFolders, ["06_Projects"]);
});

test("folder diagnostics distinguish present, absent and renamed paths", () => {
  const existing = new Set(["08_Projects", "03_Knowledge", "06_Contacts"]);
  const status = inspectConfiguredFolders(
    ["08_Projects", "02_Knowledge", "CRM", "03_Knowledge", "06_Contacts"],
    (path) => existing.has(path)
  );
  assert.deepEqual(status.filter((entry) => !entry.exists).map((entry) => entry.path), ["02_Knowledge", "CRM"]);
});

test("health API is not ready before a user-triggered Radar calculation", () => {
  const plugin = Object.create(RadarPlugin.prototype);
  plugin.settings = normalizeSettings({ includedFolders: ["08_Projects", "Missing"] });
  plugin.app = { vault: { getAbstractFileByPath: (path) => path === "08_Projects" ? {} : null } };
  const summary = plugin.getHealthSummary(Date.parse("2026-10-20T10:00:00Z"));
  assert.equal(summary.available, false);
  assert.equal(summary.reason, "not-ready");
  assert.deepEqual(summary.missingFolders, ["Missing"]);
});

test("health API summarizes fresh synthetic results without starting a scan", () => {
  const now = Date.parse("2026-10-20T10:00:00Z");
  const results = {
    generatedAt: now - 60_000,
    scannedFiles: 3,
    limited: false,
    items: [
      { flags: ["unresolved-links"], unresolvedCount: 2 },
      { flags: ["frontmatter"], unresolvedCount: 0 }
    ]
  };
  const summary = buildHealthSummary(results, [{ path: "08_Projects", exists: true }], now);
  assert.equal(summary.available, true);
  assert.equal(summary.alerts, 2);
  assert.equal(summary.brokenLinks, 2);
  assert.equal(summary.metadataIssues, 1);
});

test("health API rejects stale results", () => {
  const now = Date.parse("2026-10-20T10:00:00Z");
  const summary = buildHealthSummary({ generatedAt: now - 31 * 60_000, items: [] }, [], now);
  assert.equal(summary.available, false);
  assert.equal(summary.reason, "stale");
});

test("report identity requires both generated markers", () => {
  const { isGeneratedRadarReport } = RadarPlugin.__test;
  assert.equal(isGeneratedRadarReport("---\nplugin: sga-vault-radar\n---\n\nNote générée automatiquement par Sga Vault Radar."), true);
  assert.equal(isGeneratedRadarReport("---\ntype: note\n---\nNotes privées"), false);
  assert.equal(isGeneratedRadarReport("plugin: sga-vault-radar\nNote générée automatiquement par Sga Vault Radar."), false);
});
test("report path rejects non-Markdown and traversal or configuration paths", () => {
  const { isValidReportPath } = RadarPlugin.__test;
  for (const path of ["../private.md", "notes/file.txt", "a/.obsidian/private.md", "C:/file.md", "a\\b.md"]) {
    assert.equal(isValidReportPath(path), false, path);
  }
  assert.equal(isValidReportPath("Reports/Radar.md"), true);
});
test("existing personal note or folder is not overwritten", async () => {
  const plugin = Object.create(RadarPlugin.prototype);
  plugin.settings = normalizeSettings({ reportNotePath: "Personal.md" });
  let modified = 0, created = 0;
  plugin.app = { vault: {
    getAbstractFileByPath: () => new MockTFile(),
    read: async () => "---\ntype: note\n---\nTexte personnel",
    modify: async () => { modified++; },
    create: async () => { created++; }
  }};
  assert.equal(await plugin.exportReport({}), false);
  assert.equal(modified + created, 0);
});

test("an existing generated report can be refreshed", async () => {
  const plugin = Object.create(RadarPlugin.prototype);
  plugin.settings = normalizeSettings({ reportNotePath: "Reports/Radar.md" });
  const file = new MockTFile();
  let modified = 0;
  plugin.createReportMarkdown = () => "updated managed report";
  plugin.app = { vault: {
    getAbstractFileByPath: () => file,
    read: async () => "---\nplugin: sga-vault-radar\n---\nNote générée automatiquement par Sga Vault Radar.",
    modify: async (target, text) => {
      assert.equal(target, file);
      assert.equal(text, "updated managed report");
      modified++;
    }
  }};
  assert.equal(await plugin.exportReport({}), true);
  assert.equal(modified, 1);
});
test("an existing folder is not used as a report", async () => {
  const plugin = Object.create(RadarPlugin.prototype);
  plugin.settings = normalizeSettings({ reportNotePath: "Reports.md" });
  plugin.app = { vault: { getAbstractFileByPath: () => ({}) }};
  assert.equal(await plugin.exportReport({}), false);
});
