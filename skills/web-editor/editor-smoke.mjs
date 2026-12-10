import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const project = fileURLToPath(new URL('../..', import.meta.url));

const scratch = await mkdtemp(join(tmpdir(), 'career-wiki-editor-'));
const home = join(scratch, 'home');
const root = join(scratch, 'wiki');
const knowledge = join(root, 'knowledge');
const resumes = join(root, '.career-wiki-skill', 'resumes');
await Promise.all([home, resumes, join(knowledge, 'persons'), join(knowledge, 'experiences'), join(knowledge, 'summaries'), join(knowledge, 'projects')]
  .map(path => mkdir(path, { recursive: true })));
await writeFile(join(knowledge, 'index.md'), '---\nokf_version: "0.2"\n---\n# Career Wiki\n');
await writeFile(join(knowledge, 'persons', 'synthetic.md'), `---
type: career.person
title: 案例候选人
name: 案例候选人
current_title: Product engineer
phone: '13912345678'
email: 'synthetic@example.test'
---
`);
for (let i = 1; i <= 9; i++) {
  await writeFile(join(knowledge, 'experiences', `sample-${i}.md`), `---
type: career.experience
title: Sample role ${i}
company: 示例团队 ${i}
role: Product engineer ${i}
start: '2020-01'
end: '2021-03'
description: '${('降低重复劳动，维护交付文档。Built the release workflow and worked with the support team. ').repeat(5)} RecordEnd${i}.'
---
`);
}
await writeFile(join(knowledge, 'projects', 'delivery.md'), `---
type: career.project
name: 交付流程项目
description: 维护交付流程与数据接入。
responsibilities: 编写发布脚本与团队文档。
---
`);
for (let i = 1; i <= 9; i++) {
  await writeFile(join(knowledge, 'projects', `sample-${i}.md`), `---
type: career.project
name: Sample project ${i}
role: ProjectRole${i}.
start: '2020-01'
end: '2021-03'
description: '${'Built a project that helps teams plan and track their work. '.repeat(9)}'
responsibilities: '${'Improved the workflow and supported the team. '.repeat(6)}'
tech_stack: 'ProjectEnd${i}.'
---
`);
}
const summary = '擅长构建 AI 应用，并与团队共同维护交付流程。';
await writeFile(join(knowledge, 'summaries', 'profile.md'), `---
type: career.summary
summary_type: auto-summary
content: ${summary}
---
`);
await writeFile(join(resumes, 'sample.json'), JSON.stringify({
  id: 'sample', name: 'Synthetic resume', template: '', modules: ['person', 'experience', 'summary', 'project'],
  privacy: { mask_name: true, mask_phone: true, mask_email: true },
}));
const apiPort = process.env.SMOKE_API_PORT || '49301';
const webPort = process.env.SMOKE_WEB_PORT || '49517';
const api = `http://127.0.0.1:${apiPort}`;
const web = `http://127.0.0.1:${webPort}`;
const children = [];
function launch(args, env, cwd = project) {
  const child = spawn(process.execPath, args, {
    env: { PATH: process.env.PATH, HOME: home, ...env }, cwd, stdio: 'inherit',
  });
  children.push(child);
}
async function waitForReady(url) {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Service did not start: ${url}`);
}
let browser;
try {
  launch(['skills/resume-generator/scripts/api_server.mjs'], { WIKI_ROOT: root, PORT: apiPort });
  const status = await (await waitForReady(`${api}/api/health`)).json();
  assert.equal(status.wiki_root, await realpath(root));
  launch(['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', webPort, '--strictPort'],
    { CAREER_WIKI_API_PORT: apiPort }, join(project, 'skills/web-editor'));
  await waitForReady(`${web}/api/health`);
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await page.addInitScript(() => { delete window.showSaveFilePicker; });
  await page.goto(web);
  const preview = page.locator('.print-area');
  await preview.getByText('RecordEnd9.', { exact: false }).waitFor();
  for (let i = 1; i <= 9; i++) assert.match(await preview.innerText(), new RegExp(`RecordEnd${i}\\.`));
  assert.doesNotMatch(await preview.innerText(), /13912345678|synthetic@example.test/);
  assert.ok((await preview.locator('.a4-page').count()) > 1, 'Long résumé spans multiple pages');
  await preview.getByText('ProjectEnd9.', { exact: false }).waitFor();
  const previewPages = await preview.locator('.a4-page').allTextContents();
  for (let i = 1; i <= 9; i++) {
    const titlePage = previewPages.findIndex(text => text.includes(`ProjectRole${i}.`)) + 1;
    const endPage = previewPages.findIndex(text => text.includes(`ProjectEnd${i}.`)) + 1;
    assert.ok(titlePage && endPage, `Project ${i} appears in the preview`);
    assert.equal(titlePage, endPage, `Project ${i} title is on page ${titlePage}; its last field is on page ${endPage}`);
  }
  const clipped = await preview.locator('.a4-page').evaluateAll(pages => pages.some(p => {
    const paper = p.getBoundingClientRect();
    const style = getComputedStyle(p);
    const innerBottom = paper.bottom - parseFloat(style.paddingBottom) * paper.height / p.offsetHeight;
    return [...p.querySelectorAll('.paginate-block')].some(child => child.getBoundingClientRect().bottom > innerBottom + 3);
  }));
  assert.equal(clipped, false, 'Rendered content fits within page insets');
  const name = 'Unsaved synthetic draft';
  async function openRename() {
    await page.getByRole('button', { name: '打开简历操作菜单' }).click();
    await page.getByRole('menuitem', { name: '重命名' }).click();
    return page.getByRole('textbox', { name: '编辑简历名称' });
  }
  const rename = await openRename();
  await rename.fill(name);
  await rename.press('Enter');
  await page.getByRole('tab', { name: '图谱' }).click();
  await page.getByRole('tab', { name: '简历' }).click();
  const retainedName = await openRename();
  assert.equal(await retainedName.inputValue(), name, 'Graph navigation preserves the unsaved draft');
  await retainedName.press('Enter');
  assert.equal(JSON.parse(await readFile(join(resumes, 'sample.json'), 'utf8')).name, 'Synthetic resume');
  const template = page.getByRole('combobox', { name: '选择排版模板' });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const variants = new Set();
  for (const [id, preset] of [
    ['preset-compact', 'compact'], ['preset-editorial', 'editorial'],
    ['tech-minimal', 'index'], ['business-sidebar', 'split'],
    ['creative-color', 'band'], ['academic-plain', 'classic'], ['preset-clear', 'clear'],
  ]) {
    await template.selectOption(id);
    await page.locator(`.print-area.preset-${preset}[data-layout="ready"]`).waitFor();
    const metrics = await preview.evaluate((el) => {
      const header = el.querySelector('.resume-header');
      const date = getComputedStyle(el.querySelector('.entry-date'));
      const h = getComputedStyle(header);
      const title = getComputedStyle(el.querySelector('h1'));
      return { signature: [h.gridTemplateColumns, h.backgroundColor, h.textAlign, h.borderBottomStyle,
        title.fontFamily, title.fontSize].join('|'), numerals: date.fontVariantNumeric, font: date.fontFamily };
    });
    variants.add(metrics.signature);
    assert.match(metrics.numerals, /lining-nums.*tabular-nums/);
    assert.match(metrics.font, /Arial/);
    await page.screenshot({ path: join(scratch, `template-${preset}.png`) });
  }
  assert.equal(variants.size, 7, 'Official layouts have distinct header geometry and typography');
  await template.selectOption('creative-color');
  await page.locator('.print-area.preset-band[data-layout="ready"]').waitFor();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const outline = page.getByRole('navigation', { name: '简历章节' });
  const grips = outline.getByRole('button', { name: /拖拽排序/ });
  const first = await grips.first().getAttribute('aria-label');
  await grips.first().focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction((label) => document.querySelectorAll('.outline-grip')[1]?.getAttribute('aria-label') === label, first, { timeout: 5000 });
  const from = await grips.nth(1).boundingBox();
  const to = await grips.first().boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.waitForFunction((label) => document.querySelector('.outline-grip')?.getAttribute('aria-label') === label, first, {timeout: 3500});
  await page.screenshot({ path: join(scratch, 'desktop.png'), fullPage: true });
  async function exportAndCheck(format, requiredText) {
    await page.getByRole('button', { name: '导出', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '导出简历' });
    await dialog.getByRole('radio', { name: new RegExp(format) }).click();
    const [download] = await Promise.all([
      Promise.race([
        page.waitForEvent('download'),
        dialog.getByRole('alert').waitFor().then(async () => {
          throw new Error(`${format} export failed: ${await dialog.getByRole('alert').innerText()}`);
        }),
      ]),
      dialog.getByRole('button', { name: /下载|保存到|导出/ }).last().click(),
    ]);
    const output = join(scratch, `resume.${format.toLowerCase()}`);
    await download.saveAs(output);
    if (format === 'PDF' && process.platform === 'darwin') {
      const text = execFileSync('swift', ['-e', `
import Foundation
import PDFKit
let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!
for i in 0..<doc.pageCount {
    let page = doc.page(at: i)!
    let size = page.bounds(for: .mediaBox).size
    precondition(abs(size.width - 595) < 2 && abs(size.height - 842) < 2)
    print(page.string ?? "")
}
`, output], { encoding: 'utf8' });
      for (let i = 1; i <= 9; i++) assert.match(text, new RegExp(`RecordEnd${i}\\.`));
      assert.doesNotMatch(text, /13912345678|synthetic@example.test/);
    } else if (format !== 'PDF') {
      const text = await readFile(output, 'utf8');
      assert.doesNotMatch(text, /13912345678|synthetic@example.test|experiences\/sample-9\.md/);
      if (format === 'HTML') assert.match(text, /print-area resume-pages resume-document preset-band/);
      if (requiredText) assert.ok(text.includes(requiredText), 'Export includes the current draft');
      for (let i = 1; i <= 9; i++) assert.match(text, new RegExp(`RecordEnd${i}\\.`));
    }
  }
  await outline.getByRole('button', { name: /管理条目.*工作经历|工作经历.*管理条目/ }).click();
  const manager = page.getByRole('complementary', { name: '管理工作经历' });
  const hide = manager.getByRole('button', { name: /隐藏.*示例团队 9|隐藏.*Product engineer 9|隐藏.*Sample role 9/ });
  const show = manager.getByRole('button', { name: /^恢复条目 / });
  const experience = preview.getByText('RecordEnd9.', { exact: false });
  await manager.waitFor();
  assert.equal(await manager.getByRole('textbox').count(), 0, 'Management does not open a field editor');
  await hide.click();
  await experience.waitFor({ state: 'detached' });
  await show.click();
  await experience.waitFor();
  await manager.getByRole('button', { name: /关闭/ }).click();
  await preview.getByRole('button', { name: /维护交付流程与数据接入/ }).click();
  const projectQuick = page.getByRole('dialog', { name: '就近编辑' });
  assert.equal(await projectQuick.getByRole('textbox').count(), 1);
  await projectQuick.getByRole('button', { name: '展开编辑' }).click();
  const projectWide = page.getByRole('region', { name: '宽编辑' });
  await projectWide.getByRole('textbox', { name: '岗位职责', exact: true }).waitFor();
  assert.equal(await projectWide.getByRole('textbox', { name: '项目描述', exact: true }).evaluate(el => el === document.activeElement), true);
  await projectWide.getByRole('button', { name: '返回预览' }).click();
  const summaryTrigger = preview.getByRole('button', { name: summary, exact: true });
  await summaryTrigger.scrollIntoViewIfNeeded();
  const paperWidth = (await preview.boundingBox()).width;
  await summaryTrigger.press('Enter');
  const quick = page.getByRole('dialog', { name: '就近编辑' });
  const summaryInput = quick.getByRole('textbox', { name: '个人优势', exact: true });
  const restore = quick.getByRole('button', { name: '恢复 AI/Wiki 内容' });
  await summaryInput.waitFor();
  assert.equal(await quick.getByRole('textbox').count(), 1);
  assert.equal(await summaryInput.evaluate(el => el === document.activeElement), true);
  assert.equal((await preview.boundingBox()).width, paperWidth);
  assert.equal((await quick.boundingBox()).width, 520, 'Quick edit has more room on desktop');
  const editedSummary = summary.repeat(8) + '编辑回归测试。';
  await summaryInput.fill(editedSummary);
  await restore.waitFor();
  await preview.getByText('编辑回归测试。', { exact: false }).waitFor();
  async function assertSummaryLayout(textbox = summaryInput) {
    const { field, label, input, actions } = await textbox.evaluate(el => {
      const field = el.closest('.field-editor');
      const bounds = node => {
        const { x, y, width, bottom } = node.getBoundingClientRect();
        return { x, y, width, bottom };
      };
      return { field: bounds(field), label: bounds(el.labels[0]), input: bounds(el), actions: bounds(field.querySelector('.field-editor-actions')) };
    });
    assert.ok(Math.abs(input.width - field.width) <= 1, 'Edited summary uses the full field width');
    assert.ok(label.bottom <= input.y && input.bottom <= actions.y, 'Label, input, and actions stack vertically');
    assert.ok(Math.abs(input.x - actions.x) <= 1 && actions.width <= field.width + 1, 'Actions stay aligned within the field');
  }
  await assertSummaryLayout();
  await page.screenshot({ path: join(scratch, 'summary-desktop.png') });
  await page.setViewportSize({ width: 412, height: 860 });
  await assertSummaryLayout();
  await page.waitForFunction(() => {
    const box = document.querySelector('.quick-field-edit')?.getBoundingClientRect();
    return box && box.width === 396 && box.left >= 8 && box.right <= window.innerWidth - 8
      && box.top >= 0 && box.bottom <= window.innerHeight;
  });
  await page.screenshot({ path: join(scratch, 'quick-narrow.png') });
  await quick.getByRole('button', { name: '展开编辑' }).click();
  const wide = page.getByRole('region', { name: '宽编辑' });
  const wideInput = wide.getByRole('textbox', { name: '个人优势', exact: true });
  assert.equal(await wideInput.inputValue(), editedSummary);
  assert.equal(await wideInput.evaluate(el => el === document.activeElement), true);
  assert.equal(await preview.locator('textarea, input').count(), 0);
  assert.equal(await wide.getByRole('textbox').count(), 1);
  assert.equal(await page.getByRole('button', { name: '导出', exact: true }).isVisible(), true);
  await assertSummaryLayout(wideInput);
  await exportAndCheck('HTML', '编辑回归测试。');
  await wide.getByRole('button', { name: '恢复 AI/Wiki 内容' }).click();
  assert.equal(await wideInput.inputValue(), summary);
  await wide.getByRole('button', { name: '返回预览' }).click();
  await summaryTrigger.waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('.print-area [data-edit]'));
  await page.screenshot({ path: join(scratch, 'narrow.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await summaryTrigger.click();
  await summaryInput.fill('');
  await quick.getByRole('button', { name: '完成' }).click();
  await summaryTrigger.waitFor({ state: 'detached' });
  await outline.getByRole('button', { name: '管理条目：个人优势' }).click();
  await page.getByRole('complementary', { name: '管理个人优势' }).getByRole('button', { name: '编辑条目 1' }).click();
  assert.equal(await wideInput.inputValue(), '');
  await wide.getByRole('button', { name: '恢复 AI/Wiki 内容' }).click();
  await wide.getByRole('button', { name: '返回预览' }).click();
  await summaryTrigger.waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const format of ['JSON', 'HTML']) await exportAndCheck(format);
  if (!process.env.SMOKE_SKIP_PDF) await exportAndCheck('PDF');
  assert.equal((await readFile(join(resumes, 'sample.json'), 'utf8')).includes('Synthetic resume'), true);
  console.log(`Editor smoke artifacts: ${scratch}`);
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
