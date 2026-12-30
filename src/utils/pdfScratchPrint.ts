/** 原卷草稿打印：把带批注的原卷页面图片按 A4 分页打开打印预览窗口。 */
export function openAnnotatedPaperPrintWindow(title: string, subtitle: string, pageImages: string[]): boolean {
  const win = window.open('', '_blank')
  if (!win) return false
  const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const pages = pageImages.map((src, index) =>
    `<section class="page"><img src="${esc(src)}" alt="第 ${index + 1} 页" /></section>`).join('')
  win.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />
<title>${esc(title)}.pdf</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; }
  body { font: 13px/1.6 "Microsoft YaHei", "PingFang SC", sans-serif; color: #182c45; background: #e8edf1; }
  .toolbar { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px 20px; background: #fff; border-bottom: 1px solid #d8e3e8; }
  .doc b { display: block; font-size: 13px; }
  .doc span { font-size: 11px; color: #506078; }
  .actions { margin-left: auto; display: flex; gap: 8px; }
  .primary { padding: 8px 16px; border: 0; border-radius: 8px; background: #245476; color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; }
  .ghost { padding: 8px 12px; border: 1px solid #d8e3e8; border-radius: 8px; background: #fff; color: #506078; font-size: 12px; cursor: pointer; }
  .stage { padding: 20px 12px 40px; display: flex; flex-direction: column; align-items: center; gap: 18px; }
  .page { width: min(794px, 100%); background: #fff; box-shadow: 0 2px 12px rgba(24,44,69,.14); border-radius: 2px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
  .page img { display: block; width: 100%; height: auto; }
  @page { size: A4; margin: 0; }
  @media print {
    html, body { background: #fff; }
    .toolbar { display: none !important; }
    .stage { padding: 0; gap: 0; display: block; }
    .page { width: 210mm; height: 297mm; box-shadow: none; border-radius: 0; margin: 0; display: flex; align-items: center; break-after: page; page-break-after: always; }
    .page:last-child { break-after: auto; page-break-after: auto; }
    .page img { width: 100%; height: auto; }
  }
</style></head><body>
  <div class="toolbar">
    <div class="doc"><b>${esc(title)}.pdf</b><span>${esc(subtitle)} · 含原卷手写批注，共 ${pageImages.length} 页</span></div>
    <div class="actions"><button type="button" class="primary" onclick="window.print()">打印 / 另存为 PDF</button><button type="button" class="ghost" onclick="window.close()">关闭</button></div>
  </div>
  <div class="stage">${pages}</div>
</body></html>`)
  win.document.close()
  win.focus()
  return true
}