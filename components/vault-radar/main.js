const obsidian = require('obsidian');

const { ItemView, Notice, Plugin, PluginSettingTab, Setting, TFile } = obsidian;

const VIEW_TYPE_SGA_VAULT_RADAR = 'sga-vault-radar-view';

const DEFAULT_SETTINGS = {
  includedFolders: ['08_Projects', '03_Knowledge', '06_Contacts'],
  excludedFolders: ['03_Knowledge/MOC', 'MOC', 'Templates', '99_TOOLS', 'Archives'],
  projectFolders: ['08_Projects'],
  reportNotePath: '99_TOOLS/Sga Vault Radar/Radar.md',
  maxFilesToScan: 3500,
  maxItemsPerSection: 8,
  nowLimit: 5,
  staleAfterDays: 45,
  dueSoonDays: 7,
  requiredFrontmatterFields: ['type'],
  keywordWeights: [
    { keyword: 'urgent', weight: 18 },
    { keyword: 'blocage', weight: 16 },
    { keyword: 'bloqué', weight: 16 },
    { keyword: 'relance', weight: 14 },
    { keyword: 'à faire', weight: 12 },
    { keyword: 'a faire', weight: 12 },
    { keyword: 'todo', weight: 12 },
    { keyword: 'décision', weight: 10 },
    { keyword: 'decision', weight: 10 },
    { keyword: 'attente', weight: 10 },
    { keyword: 'prochaine action', weight: 10 }
  ]
};

function uniqueStrings(values) {
  return Array.from(new Set((values || []).map((value) => String(value || '').trim()).filter(Boolean)));
}

function normalizePathPart(value) {
  return String(value || '').trim().replace(/^\/+|\/+$/g, '');
}

function splitLines(value) {
  return String(value || '')
    .split(/\r?\n|,/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function daysBetween(fromMs, toMs) {
  return Math.max(0, Math.floor((toMs - fromMs) / 86400000));
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDateToken(value) {
  if (!value) return null;
  const text = String(value).trim();

  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const fr = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2}))?\b/);
  if (fr) {
    let year = Number(fr[3]);
    if (year < 100) year += 2000;
    const date = new Date(year, Number(fr[2]) - 1, Number(fr[1]), Number(fr[4] || 0), Number(fr[5] || 0));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateFr(timestamp) {
  if (!timestamp) return 'date inconnue';
  const date = new Date(timestamp);
  return date.toLocaleDateString('fr-FR', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function frontmatterValue(frontmatter, keys) {
  if (!frontmatter) return undefined;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(frontmatter, key)) return frontmatter[key];
  }
  return undefined;
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

function startsWithAnyFolder(path, folders) {
  const normalizedPath = normalizePathPart(path);
  const normalizedFolders = uniqueStrings(folders).map(normalizePathPart).filter(Boolean);
  if (!normalizedFolders.length) return true;
  return normalizedFolders.some((folder) => normalizedPath === folder || normalizedPath.startsWith(folder + '/'));
}

function isExcluded(path, folders) {
  const normalizedPath = normalizePathPart(path);
  return uniqueStrings(folders)
    .map(normalizePathPart)
    .filter(Boolean)
    .some((folder) => normalizedPath === folder || normalizedPath.startsWith(folder + '/'));
}

function normalizeSettings(loaded) {
  const settings = Object.assign({}, DEFAULT_SETTINGS, loaded || {});
  settings.includedFolders = uniqueStrings(settings.includedFolders);
  settings.excludedFolders = uniqueStrings(settings.excludedFolders);
  settings.projectFolders = uniqueStrings(settings.projectFolders);
  settings.requiredFrontmatterFields = uniqueStrings(settings.requiredFrontmatterFields);
  settings.keywordWeights = Array.isArray(settings.keywordWeights)
    ? settings.keywordWeights
    : DEFAULT_SETTINGS.keywordWeights;
  return settings;
}

function inspectConfiguredFolders(folders, pathExists) {
  return uniqueStrings(folders).map((path) => ({
    path: normalizePathPart(path),
    exists: Boolean(pathExists(normalizePathPart(path)))
  }));
}

function buildHealthSummary(results, folderStatus, now = Date.now(), staleAfterMs = 30 * 60 * 1000) {
  const missingFolders = (folderStatus || []).filter((entry) => !entry.exists).map((entry) => entry.path);
  if (!results) {
    return {
      contractVersion: 1,
      available: false,
      stale: false,
      reason: 'not-ready',
      source: 'sga-vault-radar',
      generatedAt: null,
      alerts: 0,
      brokenLinks: 0,
      metadataIssues: 0,
      scannedFiles: 0,
      limited: false,
      scopeIncomplete: missingFolders.length > 0,
      missingFolders
    };
  }

  const generatedAt = Number(results.generatedAt);
  const stale = !Number.isFinite(generatedAt) || Math.max(0, now - generatedAt) > staleAfterMs;
  const items = Array.isArray(results.items) ? results.items : [];
  const brokenLinks = items.reduce((sum, item) => sum + (Number(item.unresolvedCount) || 0), 0);
  const metadataIssues = items.filter((item) => Array.isArray(item.flags) && item.flags.includes('frontmatter')).length;

  return {
    contractVersion: 1,
    available: !stale,
    stale,
    ...(stale ? { reason: 'stale' } : {}),
    source: 'sga-vault-radar',
    generatedAt: Number.isFinite(generatedAt) ? new Date(generatedAt).toISOString() : null,
    alerts: items.length,
    brokenLinks,
    metadataIssues,
    scannedFiles: Number(results.scannedFiles) || 0,
    limited: Boolean(results.limited),
    scopeIncomplete: missingFolders.length > 0,
    missingFolders
  };
}
// An existing report is replaceable only if it bears Radar's generated-report markers.
function isGeneratedRadarReport(content) {
  const text = String(content || '').replace(/\r\n/g, '\n');
  const header = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  return Boolean(header && /^plugin:\s*sga-vault-radar\s*$/m.test(header[1]) &&
    text.trimEnd().endsWith('Note générée automatiquement par Sga Vault Radar.'));
}
function isValidReportPath(path) {
  return typeof path === 'string' && path.toLowerCase().endsWith('.md') &&
    !/[\\:\x00-\x1f]/.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..' && part.toLowerCase() !== '.obsidian');
}

function parseTasks(content, now, dueSoonDays) {
  const taskMatches = Array.from(content.matchAll(/^\s*[-*]\s+\[ \]\s+(.+)$/gm));
  const tasks = taskMatches.map((match) => match[1].trim());
  let overdue = 0;
  let dueSoon = 0;

  for (const task of tasks) {
    const dueMatch = task.match(/(?:📅|due::|due:)\s*(20\d{2}-\d{2}-\d{2})/i);
    if (!dueMatch) continue;
    const dueDate = parseDateToken(dueMatch[1]);
    if (!dueDate) continue;
    const diffDays = Math.floor((dueDate.getTime() - now.getTime()) / 86400000);
    if (diffDays < 0) overdue += 1;
    else if (diffDays <= dueSoonDays) dueSoon += 1;
  }

  return { total: tasks.length, overdue, dueSoon, examples: tasks.slice(0, 3) };
}

function getKeywordHits(content, keywordWeights) {
  const hits = [];
  const lowerContent = content.toLocaleLowerCase('fr-FR');

  for (const entry of keywordWeights || []) {
    const keyword = String(entry.keyword || '').trim();
    const weight = Number(entry.weight || 0);
    if (!keyword || !weight) continue;
    const escaped = escapeRegExp(keyword.toLocaleLowerCase('fr-FR'));
    const regex = new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'iu');
    if (regex.test(lowerContent)) hits.push({ keyword, weight });
  }

  return hits;
}

class SgaVaultRadarPlugin extends Plugin {
  async onload() {
    await this.loadSettings();

    this.registerView(VIEW_TYPE_SGA_VAULT_RADAR, (leaf) => new SgaVaultRadarView(leaf, this));

    this.addRibbonIcon('radar', 'Sga Vault Radar', () => this.activateView());

    this.addCommand({
      id: 'open-sga-vault-radar',
      name: 'Ouvrir Sga Vault Radar',
      callback: () => this.activateView()
    });

    this.addCommand({
      id: 'recalculate-sga-vault-radar',
      name: 'Recalculer les priorités du vault',
      callback: async () => {
        const results = await this.calculateRadar({ showNotice: true });
        await this.activateView(results);
      }
    });

    this.addSettingTab(new SgaVaultRadarSettingTab(this.app, this));
  }

  onunload() {}

  async loadSettings() {
    const loaded = await this.loadData();
    this.settings = normalizeSettings(loaded);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  getHealthSummary(now = Date.now()) {
    const folderStatus = inspectConfiguredFolders(
      this.settings?.includedFolders || DEFAULT_SETTINGS.includedFolders,
      (path) => Boolean(this.app.vault.getAbstractFileByPath(path))
    );
    return buildHealthSummary(this.lastResults || null, folderStatus, now);
  }

  getHomeSummary(now = Date.now()) {
    return this.getHealthSummary(now);
  }

  async activateView(precomputedResults) {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_SGA_VAULT_RADAR);
    let leaf = leaves[0];

    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false);
      await leaf.setViewState({ type: VIEW_TYPE_SGA_VAULT_RADAR, active: true });
    }

    this.app.workspace.revealLeaf(leaf);

    const view = leaf.view;
    if (view instanceof SgaVaultRadarView) {
      if (precomputedResults) view.setResults(precomputedResults);
      else await view.refresh();
    }
  }

  shouldScanFile(file) {
    if (!(file instanceof TFile)) return false;
    if (file.extension !== 'md') return false;
    if (isExcluded(file.path, this.settings.excludedFolders)) return false;
    return startsWithAnyFolder(file.path, this.settings.includedFolders);
  }

  async calculateRadar(options = {}) {
    const showNotice = Boolean(options.showNotice);
    const now = new Date();
    const files = this.app.vault.getMarkdownFiles().filter((file) => this.shouldScanFile(file));
    const maxFiles = Math.max(1, Number(this.settings.maxFilesToScan || DEFAULT_SETTINGS.maxFilesToScan));
    const filesToScan = files.slice(0, maxFiles);

    if (showNotice) {
      new Notice(`Sga Vault Radar : analyse de ${filesToScan.length} note(s)…`);
    }

    const items = [];

    for (const file of filesToScan) {
      try {
        const content = await this.app.vault.cachedRead(file);
        const cache = this.app.metadataCache.getFileCache(file) || {};
        const frontmatter = cache.frontmatter || {};
        const item = this.analyzeFile(file, content, frontmatter, cache, now);
        if (item.score > 0 || item.flags.length > 0) items.push(item);
      } catch (error) {
        console.error('[Sga Vault Radar] Failed to scan file', file.path, error);
      }
    }

    items.sort((a, b) => b.score - a.score || b.modifiedAt - a.modifiedAt);

    const sections = this.buildSections(items);
    const results = {
      generatedAt: now.getTime(),
      scannedFiles: filesToScan.length,
      totalEligibleFiles: files.length,
      limited: filesToScan.length < files.length,
      items,
      sections,
      settingsSnapshot: Object.assign({}, this.settings)
    };

    this.lastResults = results;

    if (showNotice) {
      new Notice(`Sga Vault Radar : ${items.length} élément(s) utiles repérés.`);
    }

    return results;
  }

  analyzeFile(file, content, frontmatter, cache, now) {
    let score = 0;
    const reasons = [];
    const flags = [];

    const modificationFromYaml = frontmatterValue(frontmatter, ['modification', 'modified', 'updated']);
    const yamlDate = parseDateToken(modificationFromYaml);
    const modifiedAt = yamlDate ? yamlDate.getTime() : file.stat.mtime;
    const ageDays = daysBetween(modifiedAt, now.getTime());

    const isProject = startsWithAnyFolder(file.path, this.settings.projectFolders)
      || String(frontmatterValue(frontmatter, ['type', 'category']) || '').toLocaleLowerCase('fr-FR').includes('projet')
      || asArray(frontmatterValue(frontmatter, ['tags', 'tag'])).some((tag) => String(tag).toLocaleLowerCase('fr-FR').includes('projet'));

    if (isProject) {
      score += 10;
      flags.push('project');
      reasons.push('projet');
    }

    if (ageDays >= Number(this.settings.staleAfterDays || DEFAULT_SETTINGS.staleAfterDays)) {
      const stalePoints = Math.min(22, 8 + Math.floor(ageDays / 20));
      score += stalePoints;
      flags.push('stale');
      reasons.push(`${ageDays} j sans revue`);
    }

    const tasks = parseTasks(content, now, Number(this.settings.dueSoonDays || DEFAULT_SETTINGS.dueSoonDays));
    if (tasks.total > 0) {
      const taskPoints = Math.min(24, 8 + tasks.total * 3);
      score += taskPoints;
      flags.push('tasks');
      reasons.push(`${tasks.total} tâche(s) ouverte(s)`);
    }

    if (tasks.overdue > 0) {
      score += Math.min(28, 16 + tasks.overdue * 6);
      flags.push('overdue');
      reasons.push(`${tasks.overdue} tâche(s) en retard`);
    }

    if (tasks.dueSoon > 0) {
      score += Math.min(18, 8 + tasks.dueSoon * 4);
      flags.push('due-soon');
      reasons.push(`${tasks.dueSoon} échéance(s) proche(s)`);
    }

    const keywordHits = getKeywordHits(content, this.settings.keywordWeights);
    if (keywordHits.length > 0) {
      const points = Math.min(24, keywordHits.reduce((sum, hit) => sum + hit.weight, 0));
      score += points;
      flags.push('keywords');
      reasons.push(`mot(s) d'attention : ${keywordHits.slice(0, 3).map((hit) => hit.keyword).join(', ')}`);
    }

    const unresolvedLinks = this.app.metadataCache.unresolvedLinks?.[file.path] || {};
    const unresolvedCount = Object.keys(unresolvedLinks).length;
    if (unresolvedCount > 0) {
      score += Math.min(12, 4 + unresolvedCount);
      flags.push('unresolved-links');
      reasons.push(`${unresolvedCount} lien(s) non résolu(s)`);
    }

    const links = cache.links || [];
    const backlinksCache = typeof this.app.metadataCache.getBacklinksForFile === 'function'
      ? this.app.metadataCache.getBacklinksForFile(file)
      : null;
    const backlinks = backlinksCache?.data || {};
    const backlinkCount = Object.keys(backlinks).length;
    if (links.length === 0 && backlinkCount === 0 && !isProject) {
      score += 8;
      flags.push('isolated');
      reasons.push('note isolée');
    }

    const missingRequiredFields = uniqueStrings(this.settings.requiredFrontmatterFields)
      .filter((field) => frontmatterValue(frontmatter, [field]) === undefined);
    if (missingRequiredFields.length > 0) {
      score += Math.min(10, missingRequiredFields.length * 5);
      flags.push('frontmatter');
      reasons.push(`champ(s) manquant(s) : ${missingRequiredFields.join(', ')}`);
    }

    const todoCommentCount = (content.match(/<!--\s*TODO|FIXME|XXX/gi) || []).length;
    if (todoCommentCount > 0) {
      score += Math.min(12, todoCommentCount * 6);
      flags.push('technical-todo');
      reasons.push(`${todoCommentCount} commentaire(s) TODO`);
    }

    if (score > 0 && reasons.length === 0) reasons.push('signal faible');

    let category = 'attention';
    if (flags.includes('overdue') || flags.includes('due-soon') || keywordHits.some((hit) => hit.weight >= 16)) category = 'now';
    else if (isProject) category = 'projects';
    else if (flags.includes('stale')) category = 'dormant';
    else if (flags.includes('frontmatter') || flags.includes('unresolved-links') || flags.includes('isolated')) category = 'clarify';

    return {
      path: file.path,
      basename: file.basename,
      score: clampScore(score),
      category,
      reasons: reasons.slice(0, 6),
      flags,
      modifiedAt,
      ageDays,
      isProject,
      tasks,
      unresolvedCount,
      backlinkCount,
      outgoingLinkCount: links.length,
      frontmatter: {
        type: frontmatterValue(frontmatter, ['type']),
        sousType: frontmatterValue(frontmatter, ['sous-type', 'sous_type']),
        domaine: frontmatterValue(frontmatter, ['domaine'])
      }
    };
  }

  buildSections(items) {
    const maxItems = Math.max(1, Number(this.settings.maxItemsPerSection || DEFAULT_SETTINGS.maxItemsPerSection));
    const nowLimit = Math.max(1, Number(this.settings.nowLimit || DEFAULT_SETTINGS.nowLimit));

    const byCategory = (category) => items.filter((item) => item.category === category);

    const now = items
      .filter((item) => item.category === 'now' || item.score >= 70)
      .slice(0, nowLimit);

    const nowPaths = new Set(now.map((item) => item.path));

    return {
      now,
      projects: byCategory('projects').filter((item) => !nowPaths.has(item.path)).slice(0, maxItems),
      dormant: byCategory('dormant').filter((item) => !nowPaths.has(item.path)).slice(0, maxItems),
      clarify: byCategory('clarify').filter((item) => !nowPaths.has(item.path)).slice(0, maxItems),
      attention: byCategory('attention').filter((item) => !nowPaths.has(item.path)).slice(0, maxItems)
    };
  }

  async exportReport(results) {
    const data = results || this.lastResults || await this.calculateRadar();
    const path = normalizePathPart(this.settings.reportNotePath || DEFAULT_SETTINGS.reportNotePath);
    if (!isValidReportPath(path)) {
      new Notice('Sga Vault Radar : chemin Markdown invalide.');
      return false;
    }
    const folderPath = path.split('/').slice(0, -1).join('/');
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing) {
      if (!(existing instanceof TFile) || !isGeneratedRadarReport(await this.app.vault.read(existing))) {
        new Notice('Sga Vault Radar : rapport non écrit, la destination existe et ne porte pas les marqueurs Radar.');
        return false;
      }
      // Only a Radar-generated report may be replaced; it is a disposable managed document.
      await this.app.vault.modify(existing, this.createReportMarkdown(data));
    } else {
      if (folderPath) await this.ensureFolder(folderPath);
      await this.app.vault.create(path, this.createReportMarkdown(data));
    }

    new Notice(`Sga Vault Radar : rapport mis à jour (${path}).`);
    return true;
  }

  async ensureFolder(folderPath) {
    const parts = normalizePathPart(folderPath).split('/').filter(Boolean);
    let current = '';

    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      const existing = this.app.vault.getAbstractFileByPath(current);
      if (!existing) await this.app.vault.createFolder(current);
    }
  }

  createReportMarkdown(results) {
    const lines = [];
    lines.push('---');
    lines.push('type: dashboard');
    lines.push('plugin: sga-vault-radar');
    lines.push(`modification: ${new Date(results.generatedAt).toLocaleString('fr-FR')}`);
    lines.push('---');
    lines.push('');
    lines.push('# Sga Vault Radar');
    lines.push('');
    lines.push(`Rapport généré le ${new Date(results.generatedAt).toLocaleString('fr-FR')}.`);
    lines.push('');
    lines.push(`Notes analysées : ${results.scannedFiles}${results.limited ? ` / ${results.totalEligibleFiles} éligibles` : ''}.`);
    lines.push('');

    this.appendReportSection(lines, 'À voir maintenant', results.sections.now);
    this.appendReportSection(lines, 'Projets à surveiller', results.sections.projects);
    this.appendReportSection(lines, 'Notes dormantes', results.sections.dormant);
    this.appendReportSection(lines, 'À clarifier', results.sections.clarify);
    this.appendReportSection(lines, 'Autres signaux', results.sections.attention);

    lines.push('');
    lines.push('---');
    lines.push('');
    lines.push('Note générée automatiquement par Sga Vault Radar.');
    return lines.join('\n');
  }

  appendReportSection(lines, title, items) {
    lines.push(`# ${title}`);
    lines.push('');
    if (!items || !items.length) {
      lines.push('_Rien à signaler._');
      lines.push('');
      return;
    }

    for (const item of items) {
      lines.push(`- [[${item.path}|${item.basename}]] — score ${item.score}/100 — ${item.reasons.join(' · ')}`);
    }
    lines.push('');
  }
}

class SgaVaultRadarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.results = null;
  }

  getViewType() {
    return VIEW_TYPE_SGA_VAULT_RADAR;
  }

  getDisplayText() {
    return 'Sga Vault Radar';
  }

  getIcon() {
    return 'radar';
  }

  async onOpen() {
    await this.refresh();
  }

  async onClose() {}

  setResults(results) {
    this.results = results;
    this.render();
  }

  async refresh() {
    this.renderLoading();
    const results = await this.plugin.calculateRadar();
    this.setResults(results);
  }

  renderLoading() {
    const container = this.contentEl;
    container.empty();
    container.addClass('sga-vault-radar-view');
    container.createDiv({ cls: 'sga-radar-loading', text: 'Analyse du vault en cours…' });
  }

  render() {
    const container = this.contentEl;
    container.empty();
    container.addClass('sga-vault-radar-view');

    const results = this.results;
    if (!results) {
      this.renderLoading();
      return;
    }

    this.renderHeader(container, results);
    this.renderSummary(container, results);
    this.renderSection(container, 'À voir maintenant', results.sections.now, 'Aucun signal prioritaire immédiat.');
    this.renderSection(container, 'Projets à surveiller', results.sections.projects, 'Aucun projet ne ressort fortement.');
    this.renderSection(container, 'Notes dormantes', results.sections.dormant, 'Aucune note dormante notable.');
    this.renderSection(container, 'À clarifier', results.sections.clarify, 'Rien de vraiment ambigu dans le périmètre analysé.');
    this.renderSection(container, 'Autres signaux', results.sections.attention, 'Aucun autre signal utile.');

    const footer = container.createDiv({ cls: 'sga-radar-footer' });
    footer.setText(`Dernier calcul : ${new Date(results.generatedAt).toLocaleString('fr-FR')}. Le score est volontairement heuristique : il aide à trier l'attention, il ne remplace pas ton jugement.`);
  }

  renderHeader(container, results) {
    const header = container.createDiv({ cls: 'sga-radar-header' });
    const titleBlock = header.createDiv({ cls: 'sga-radar-title-block' });
    titleBlock.createEl('h2', { cls: 'sga-radar-title', text: 'Sga Vault Radar' });
    titleBlock.createDiv({ cls: 'sga-radar-subtitle', text: 'Ce qui mérite ton attention dans le vault.' });

    const actions = header.createDiv({ cls: 'sga-radar-actions' });
    const refreshButton = actions.createEl('button', { cls: 'sga-radar-button', text: 'Recalculer' });
    refreshButton.addEventListener('click', () => this.refresh());

    const exportButton = actions.createEl('button', { cls: 'sga-radar-button', text: 'Exporter' });
    exportButton.addEventListener('click', () => this.plugin.exportReport(results));
  }

  renderSummary(container, results) {
    const summary = container.createDiv({ cls: 'sga-radar-summary' });
    this.renderStat(summary, results.scannedFiles, 'notes analysées');
    this.renderStat(summary, results.sections.now.length, 'maintenant');
    this.renderStat(summary, results.sections.projects.length, 'projets');
    this.renderStat(summary, results.sections.dormant.length, 'dormantes');
    this.renderStat(summary, results.sections.clarify.length, 'à clarifier');
  }

  renderStat(parent, number, label) {
    const card = parent.createDiv({ cls: 'sga-radar-stat-card' });
    card.createDiv({ cls: 'sga-radar-stat-number', text: String(number) });
    card.createDiv({ cls: 'sga-radar-stat-label', text: label });
  }

  renderSection(container, title, items, emptyText) {
    const section = container.createDiv({ cls: 'sga-radar-section' });
    section.createEl('h3', { cls: 'sga-radar-section-title', text: title });

    if (!items || !items.length) {
      section.createDiv({ cls: 'sga-radar-empty', text: emptyText });
      return;
    }

    const list = section.createDiv({ cls: 'sga-radar-card-list' });
    for (const item of items) this.renderItemCard(list, item);
  }

  renderItemCard(parent, item) {
    const card = parent.createDiv({ cls: 'sga-radar-card' });
    const top = card.createDiv({ cls: 'sga-radar-card-top' });
    const titleBlock = top.createDiv();
    titleBlock.createEl('h4', { cls: 'sga-radar-file-title', text: item.basename });
    titleBlock.createDiv({ cls: 'sga-radar-file-path', text: `${item.path} · modifié le ${formatDateFr(item.modifiedAt)}` });

    const score = top.createDiv({ cls: item.score >= 70 ? 'sga-radar-score sga-radar-score-high' : 'sga-radar-score' });
    score.setText(String(item.score));

    const reasons = card.createDiv({ cls: 'sga-radar-reasons' });
    for (const reason of item.reasons) reasons.createSpan({ cls: 'sga-radar-reason', text: reason });

    const actions = card.createDiv({ cls: 'sga-radar-card-actions' });
    const openButton = actions.createEl('button', { cls: 'sga-radar-small-button', text: 'Ouvrir' });
    openButton.addEventListener('click', async () => {
      const file = this.app.vault.getAbstractFileByPath(item.path);
      if (file instanceof TFile) {
        const leaf = this.app.workspace.getLeaf(false);
        await leaf.openFile(file);
      } else {
        new Notice(`Fichier introuvable : ${item.path}`);
      }
    });
  }
}

class SgaVaultRadarSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass('sga-radar-settings');

    containerEl.createEl('h2', { text: 'Sga Vault Radar' });
    containerEl.createEl('p', {
      text: 'Réglages du périmètre analysé et des signaux à faire remonter. Un champ vide dans les dossiers inclus signifie : tout le vault.'
    });

    new Setting(containerEl)
      .setName('Dossiers inclus')
      .setDesc('Un dossier par ligne, ou séparés par des virgules. Laisse vide pour analyser tout le vault.')
      .addTextArea((text) => {
        text.setValue((this.plugin.settings.includedFolders || []).join('\n'));
        text.onChange(async (value) => {
          this.plugin.settings.includedFolders = splitLines(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Dossiers exclus')
      .setDesc('Un dossier par ligne, ou séparés par des virgules. Ces dossiers ne seront jamais analysés.')
      .addTextArea((text) => {
        text.setValue((this.plugin.settings.excludedFolders || []).join('\n'));
        text.onChange(async (value) => {
          this.plugin.settings.excludedFolders = splitLines(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Dossiers projets')
      .setDesc('Les notes dans ces dossiers sont traitées comme des projets.')
      .addTextArea((text) => {
        text.setValue((this.plugin.settings.projectFolders || []).join('\n'));
        text.onChange(async (value) => {
          this.plugin.settings.projectFolders = splitLines(value);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Note de rapport')
      .setDesc('Chemin du rapport généré. Une note existante non reconnue comme rapport Radar est protégée. Ne pas éditer manuellement le rapport géré.')
      .addText((text) => {
        text.setValue(this.plugin.settings.reportNotePath || DEFAULT_SETTINGS.reportNotePath);
        text.onChange(async (value) => {
          this.plugin.settings.reportNotePath = value.trim() || DEFAULT_SETTINGS.reportNotePath;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Nombre maximum de notes à analyser')
      .setDesc('Augmente si ton vault dépasse cette limite, baisse si le calcul devient trop lent.')
      .addText((text) => {
        text.setValue(String(this.plugin.settings.maxFilesToScan || DEFAULT_SETTINGS.maxFilesToScan));
        text.onChange(async (value) => {
          const parsed = Number(value);
          this.plugin.settings.maxFilesToScan = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : DEFAULT_SETTINGS.maxFilesToScan;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Ancienneté avant signal dormant')
      .setDesc('Nombre de jours sans modification avant de considérer une note comme dormante.')
      .addText((text) => {
        text.setValue(String(this.plugin.settings.staleAfterDays || DEFAULT_SETTINGS.staleAfterDays));
        text.onChange(async (value) => {
          const parsed = Number(value);
          this.plugin.settings.staleAfterDays = Number.isFinite(parsed) && parsed >= 1 ? Math.round(parsed) : DEFAULT_SETTINGS.staleAfterDays;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Échéance proche')
      .setDesc('Nombre de jours pour considérer une tâche datée comme proche.')
      .addText((text) => {
        text.setValue(String(this.plugin.settings.dueSoonDays || DEFAULT_SETTINGS.dueSoonDays));
        text.onChange(async (value) => {
          const parsed = Number(value);
          this.plugin.settings.dueSoonDays = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : DEFAULT_SETTINGS.dueSoonDays;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName('Champs YAML requis')
      .setDesc('Un champ par ligne, ou séparés par des virgules. Exemple : type.')
      .addTextArea((text) => {
        text.setValue((this.plugin.settings.requiredFrontmatterFields || []).join('\n'));
        text.onChange(async (value) => {
          this.plugin.settings.requiredFrontmatterFields = splitLines(value);
          await this.plugin.saveSettings();
        });
      });
  }
}

module.exports = SgaVaultRadarPlugin;
module.exports.__test = {
  DEFAULT_SETTINGS,
  normalizeSettings,
  inspectConfiguredFolders,
  buildHealthSummary,
  startsWithAnyFolder,
  isGeneratedRadarReport,
  isValidReportPath
};
