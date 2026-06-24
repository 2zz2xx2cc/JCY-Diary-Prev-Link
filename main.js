/*
 * JCY-Diary-Prev-Link Plugin
 * 当在日记目录下创建新文件时，自动在 frontmatter 中插入「上一篇日记」属性。
 */

const { Plugin, TFile, normalizePath } = require('obsidian');

// ── 默认设置 ──────────────────────────────────────────────
const DEFAULT_SETTINGS = {
  // 日记所在文件夹（相对 vault 根目录）
  diaryFolder: '日记',
  // frontmatter 属性名
  propertyKey: '上一篇日记',
};

// ── 设置面板 ──────────────────────────────────────────────
class DiaryPrevLinkSettingTab extends require('obsidian').PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'JCY-Diary-Prev-Link 设置' });

    new require('obsidian').Setting(containerEl)
      .setName('日记文件夹')
      .setDesc('日记文件所在的文件夹路径（相对 vault 根目录）')
      .addText(text =>
        text
          .setPlaceholder('日记')
          .setValue(this.plugin.settings.diaryFolder)
          .onChange(async value => {
            this.plugin.settings.diaryFolder = value.trim();
            await this.plugin.saveSettings();
          })
      );

    new require('obsidian').Setting(containerEl)
      .setName('属性名')
      .setDesc('写入 frontmatter 的属性 key')
      .addText(text =>
        text
          .setPlaceholder('上一篇日记')
          .setValue(this.plugin.settings.propertyKey)
          .onChange(async value => {
            this.plugin.settings.propertyKey = value.trim();
            await this.plugin.saveSettings();
          })
      );
  }
}

// ── 主插件 ────────────────────────────────────────────────
class DiaryPrevLinkPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new DiaryPrevLinkSettingTab(this.app, this));

    // 监听文件创建事件
    this.registerEvent(
      this.app.vault.on('create', file => this.handleCreate(file))
    );

    console.log('[DiaryPrevLink] 插件已加载');
  }

  onunload() {
    console.log('[DiaryPrevLink] 插件已卸载');
  }

  // ── 核心逻辑 ──────────────────────────────────────────
  async handleCreate(file) {
    // 只处理 markdown 文件
    if (!(file instanceof TFile) || file.extension !== 'md') return;

    const folder = normalizePath(this.settings.diaryFolder);

    // 判断文件是否在日记目录下（直接子文件，不含子目录）
    const fileFolder = normalizePath(file.parent?.path ?? '');
    if (fileFolder !== folder) return;

    // 稍等一下，确保文件已经完全创建（Obsidian 有时 create 事件触发时文件还是空的）
    await sleep(300);

    // 找到上一篇日记
    const prevFile = this.findPrevDiary(file);
    if (!prevFile) {
      console.log('[DiaryPrevLink] 没有找到上一篇日记，跳过');
      return;
    }

    // 写入 frontmatter
    await this.insertFrontmatter(file, prevFile);
  }

  /**
   * 在所有日记文件中，找到日期比 currentFile 早且最近的那一篇。
   * 日期从文件名中提取，格式：【日记】YYYY-MM-DD-...
   */
  findPrevDiary(currentFile) {
    const folder = normalizePath(this.settings.diaryFolder);
    const allFiles = this.app.vault.getMarkdownFiles().filter(f => {
      const fFolder = normalizePath(f.parent?.path ?? '');
      return fFolder === folder && f.path !== currentFile.path;
    });

    const currentDate = extractDate(currentFile.name);
    if (!currentDate) return null;

    let prevFile = null;
    let prevDate = null;

    for (const f of allFiles) {
      const d = extractDate(f.name);
      if (!d) continue;
      if (d >= currentDate) continue; // 只要比当前早的
      if (!prevDate || d > prevDate) {
        prevDate = d;
        prevFile = f;
      }
    }

    return prevFile;
  }

  /**
   * 在文件头部插入 frontmatter。
   * 如果文件已有 frontmatter，则在其中追加属性；否则新建 frontmatter 块。
   */
  async insertFrontmatter(file, prevFile) {
    const key = this.settings.propertyKey;
    // 链接值：不含扩展名的文件名
    const prevName = prevFile.basename;
    const linkValue = `"[[${prevName}]]"`;

    let content = await this.app.vault.read(file);

    // 检查是否已有该属性，避免重复写入
    if (content.includes(`${key}:`)) {
      console.log('[DiaryPrevLink] 属性已存在，跳过');
      return;
    }

    const newLine = `${key}: ${linkValue}`;

    if (content.startsWith('---')) {
      // 已有 frontmatter，在第一个 --- 后插入
      const endIndex = content.indexOf('\n---', 3);
      if (endIndex !== -1) {
        content =
          content.slice(0, endIndex) +
          '\n' + newLine +
          content.slice(endIndex);
      }
    } else {
      // 没有 frontmatter，在文件最前面新建
      content = `---\n${newLine}\n---\n` + (content ? '\n' + content : '');
    }

    await this.app.vault.modify(file, content);
    console.log(`[DiaryPrevLink] 已写入属性：${key} -> [[${prevName}]]`);
  }

  // ── 设置持久化 ────────────────────────────────────────
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}

// ── 工具函数 ──────────────────────────────────────────────

/**
 * 从文件名中提取日期字符串（YYYY-MM-DD），返回 Date 对象或 null。
 * 支持格式：【日记】2026-06-18-第25周周4.md
 */
function extractDate(filename) {
  const match = filename.match(/(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const d = new Date(match[1]);
  return isNaN(d.getTime()) ? null : d;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = DiaryPrevLinkPlugin;
