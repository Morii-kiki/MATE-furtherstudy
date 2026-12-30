export type DraftPrintItem = {
  label: string
  section?: string
  answer?: string
  note?: string
  drawing?: string | null
  reference?: string
}

const esc = (value: string | undefined | null) => (value || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** 打开 A4 分页的 PDF 预览窗口，按题号排出答案、文字思路与手绘草稿，可直接打印或另存为 PDF。 */
export function openDraftPrintWindow(title: string, subtitle: string, items: DraftPrintItem[]): boolean {
  const win = window.open('', '_blank')
  if (!win) return false
  const count = items.filter(item => item.note?.trim() || item.drawing || item.answer?.trim()).length
  const data = JSON.stringify(items).replace(/</g, '\\u003c')
  win.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />
<title>${esc(title)}.pdf</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body { font: 14px/1.7 "Microsoft YaHei", "PingFang SC", sans-serif; color: #182c45; background: #e8edf1; display: flex; flex-direction: column; }
  .toolbar { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 10px 20px; background: #fff; border-bottom: 1px solid #d8e3e8; box-shadow: 0 1px 4px rgba(24,44,69,.06); }
  .doc { display: flex; flex-direction: column; min-width: 180px; }
  .doc b { font-size: 13px; }
  .doc span { font-size: 11px; color: #506078; }
  .seg { display: inline-flex; border: 1px solid #d8e3e8; border-radius: 8px; overflow: hidden; }
  .seg button { border: 0; background: #fff; color: #506078; padding: 7px 12px; font-size: 12px; cursor: pointer; }
  .seg button[aria-pressed="true"] { background: #e3eef2; color: #245476; font-weight: 600; }
  .zoom { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #506078; }
  .zoom button { width: 28px; height: 28px; border: 1px solid #d8e3e8; border-radius: 6px; background: #fff; color: #245476; cursor: pointer; font-size: 15px; line-height: 1; }
  .actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }
  #status { font-size: 11px; color: #506078; }
  .primary { padding: 8px 16px; border: 0; border-radius: 8px; background: #245476; color: #fff; font-size: 13px; font-weight: 600; cursor: pointer; }
  .ghost { padding: 8px 12px; border: 1px solid #d8e3e8; border-radius: 8px; background: #fff; color: #506078; font-size: 12px; cursor: pointer; }
  .stage { flex: 1; overflow: auto; padding: 24px 16px 48px; }
  .pages { display: flex; flex-direction: column; align-items: center; gap: 20px; }
  .page { width: 794px; height: 1123px; flex: none; background: #fff; box-shadow: 0 2px 12px rgba(24,44,69,.14); border-radius: 2px; display: flex; flex-direction: column; padding: 40px 48px 36px; }
  .head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 11px; color: #94a3b8; border-bottom: 1px solid #e6edf0; padding-bottom: 10px; margin-bottom: 16px; }
  .head b { color: #506078; font-weight: 600; }
  .content { flex: 1; min-height: 0; }
  .foot { border-top: 1px solid #e6edf0; padding-top: 10px; text-align: center; font-size: 11px; color: #94a3b8; }
  .item { margin-bottom: 12px; padding: 10px 12px; border: 1px solid #d8e3e8; border-radius: 8px; break-inside: avoid; page-break-inside: avoid; }
  .item h2 { margin: 0 0 6px; font-size: 15px; color: #245476; display: flex; justify-content: space-between; gap: 8px; }
  .item h2 span { font-size: 11px; font-weight: 400; color: #506078; }
  .row, .ref { margin: 4px 0; }
  .ref { color: #506078; font-size: 12px; }
  .block { margin-top: 8px; }
  .note { margin-top: 4px; padding: 8px 10px; border-radius: 6px; background: #f6f9fa; white-space: pre-wrap; word-break: break-word; }
  img { display: block; margin-top: 6px; max-width: 100%; max-height: 300px; border: 1px solid #e2e8f0; border-radius: 6px; }
  .muted, .item.empty { color: #94a3b8; }
  @page { size: A4; margin: 0; }
  @media print {
    html, body { height: auto; background: #fff; display: block; }
    .toolbar { display: none !important; }
    .stage { padding: 0; overflow: visible; }
    .pages { gap: 0; zoom: 1 !important; }
    .page { width: 210mm; height: 297mm; box-shadow: none; border-radius: 0; margin: 0; break-after: page; page-break-after: always; }
    .page:last-child { break-after: auto; page-break-after: auto; }
  }
</style></head><body>
  <div class="toolbar">
    <div class="doc"><b>${esc(title)}.pdf</b><span>${esc(subtitle)} · 按题号留存，不参与判分</span></div>
    <div class="seg" role="group" aria-label="预览范围">
      <button type="button" id="range-all" aria-pressed="false">全部（按题号）</button>
      <button type="button" id="range-filled" aria-pressed="true">仅有作答 / 草稿</button>
    </div>
    <div class="zoom"><button type="button" id="zoom-out" aria-label="缩小">−</button><span id="zoom-label">100%</span><button type="button" id="zoom-in" aria-label="放大">+</button></div>
    <div class="actions"><span id="status">共 ${items.length} 个答题项，其中 ${count} 项有作答或草稿</span><button type="button" class="primary" onclick="window.print()">打印 / 另存为 PDF</button><button type="button" class="ghost" onclick="window.close()">关闭</button></div>
  </div>
  <div class="stage"><div class="pages" id="pages"></div></div>
  <script>
    const ITEMS = ${data};
    const DOC_TITLE = ${JSON.stringify(title).replace(/</g, '\\u003c')};
    const DOC_SUB = ${JSON.stringify(subtitle).replace(/</g, '\\u003c')};
    const esc = function (v) { return (v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;') };
    const hasContent = function (item) { return !!(item.note && item.note.trim() || item.drawing || item.answer && item.answer.trim()) };
    let range = ${count} > 0 ? 'filled' : 'all', zoom = 1;
    const pagesEl = document.getElementById('pages');
    const statusEl = document.getElementById('status');
    const zoomLabel = document.getElementById('zoom-label');

    function makeItem(item) {
      const note = item.note && item.note.trim();
      const answer = item.answer && item.answer.trim();
      const reference = item.reference && item.reference.trim();
      const empty = !note && !item.drawing && !answer;
      const el = document.createElement('section');
      el.className = 'item' + (empty ? ' empty' : '');
      el.innerHTML = '<h2>' + esc(item.label) + (item.section ? '<span>' + esc(item.section) + '</span>' : '') + '</h2>'
        + (answer ? '<p class="row"><b>我的答案：</b>' + esc(answer) + '</p>' : '')
        + (note ? '<div class="block"><b>解题思路：</b><div class="note">' + esc(note) + '</div></div>' : '')
        + (item.drawing ? '<div class="block"><b>手绘草稿：</b><img src="' + esc(item.drawing) + '" alt="草稿" /></div>' : '')
        + (reference ? '<p class="ref"><b>参考答案：</b>' + esc(reference) + '</p>' : '')
        + (empty ? '<p class="muted">未作答、未留草稿</p>' : '');
      return el;
    }

    function makePage() {
      const page = document.createElement('div');
      page.className = 'page';
      page.innerHTML = '<div class="head"><b>' + esc(DOC_TITLE) + '</b><span>' + esc(DOC_SUB) + '</span></div>'
        + '<div class="content"></div><div class="foot"></div>';
      return page;
    }

    async function paginate() {
      const list = range === 'filled' ? ITEMS.filter(hasContent) : ITEMS;
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;left:-9999px;top:0;width:698px;visibility:hidden;';
      document.body.appendChild(host);
      const blocks = list.map(function (item) { const el = makeItem(item); host.appendChild(el); return el });
      const imgs = Array.from(host.querySelectorAll('img'));
      await Promise.all(imgs.map(function (img) {
        return img.decode ? img.decode().catch(function () {}) : new Promise(function (done) { img.onload = img.onerror = done });
      }));
      pagesEl.innerHTML = '';
      let page = makePage(), used = 0;
      pagesEl.appendChild(page);
      blocks.forEach(function (el) {
        const h = el.getBoundingClientRect().height + 12;
        if (used + h > 900 && used > 0) { page = makePage(); pagesEl.appendChild(page); used = 0 }
        page.querySelector('.content').appendChild(el);
        used += h;
      });
      host.remove();
      const pages = pagesEl.querySelectorAll('.page');
      pages.forEach(function (p, i) { p.querySelector('.foot').textContent = '第 ' + (i + 1) + ' / ' + pages.length + ' 页' });
      statusEl.textContent = '共 ' + pages.length + ' 页 · ' + list.length + ' 个答题项' + (range === 'filled' ? '（仅有作答或草稿）' : '（共 ' + ${count} + ' 项有作答或草稿）');
    }

    function setRange(value) {
      range = value;
      document.getElementById('range-all').setAttribute('aria-pressed', String(value === 'all'));
      document.getElementById('range-filled').setAttribute('aria-pressed', String(value === 'filled'));
      paginate();
    }
    function setZoom(value) {
      zoom = Math.max(0.6, Math.min(1.4, Math.round(value * 100) / 100));
      pagesEl.style.zoom = String(zoom);
      zoomLabel.textContent = Math.round(zoom * 100) + '%';
    }
    document.getElementById('range-all').onclick = function () { setRange('all') };
    document.getElementById('range-filled').onclick = function () { setRange('filled') };
    document.getElementById('zoom-out').onclick = function () { setZoom(zoom - 0.1) };
    document.getElementById('zoom-in').onclick = function () { setZoom(zoom + 0.1) };
    setRange(range);
  </script>
</body></html>`)
  win.document.close()
  win.focus()
  return true
}
