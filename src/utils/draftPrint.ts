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

/** 打开独立的打印页，按题号顺序排出答案、文字思路与手绘草稿，可直接打印或另存为 PDF。 */
export function openDraftPrintWindow(title: string, subtitle: string, items: DraftPrintItem[]): boolean {
  const win = window.open('', '_blank')
  if (!win) return false
  const count = items.filter(item => item.note?.trim() || item.drawing || item.answer?.trim()).length
  const blocks = items.map(item => {
    const note = item.note?.trim()
    const answer = item.answer?.trim()
    const reference = item.reference?.trim()
    const empty = !note && !item.drawing && !answer
    return `<section class="item${empty ? ' empty' : ''}">
      <h2>${esc(item.label)}${item.section ? `<span>${esc(item.section)}</span>` : ''}</h2>
      ${answer ? `<p class="row"><b>我的答案：</b>${esc(answer)}</p>` : ''}
      ${note ? `<div class="block"><b>解题思路：</b><div class="note">${esc(note)}</div></div>` : ''}
      ${item.drawing ? `<div class="block"><b>手绘草稿：</b><img src="${esc(item.drawing)}" alt="草稿" /></div>` : ''}
      ${reference ? `<p class="ref"><b>参考答案：</b>${esc(reference)}</p>` : ''}
      ${empty ? '<p class="muted">未作答、未留草稿</p>' : ''}
    </section>`
  }).join('\n')
  win.document.write(`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />
<title>${esc(title)} · 草稿与思路</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 32px; font: 14px/1.7 "Microsoft YaHei", "PingFang SC", sans-serif; color: #182c45; background: #fff; }
  .bar { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid #d8e3e8; }
  .bar button { padding: 8px 16px; border: 0; border-radius: 8px; background: #245476; color: #fff; font-size: 13px; cursor: pointer; }
  .bar span { color: #506078; font-size: 12px; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .sub { margin: 0 0 20px; color: #506078; font-size: 12px; }
  .item { margin-bottom: 16px; padding: 12px 14px; border: 1px solid #d8e3e8; border-radius: 10px; break-inside: avoid; page-break-inside: avoid; }
  .item h2 { margin: 0 0 8px; font-size: 15px; color: #245476; display: flex; justify-content: space-between; }
  .item h2 span { font-size: 11px; font-weight: 400; color: #506078; }
  .row, .ref { margin: 4px 0; }
  .ref { color: #506078; font-size: 12px; }
  .block { margin-top: 8px; }
  .note { margin-top: 4px; padding: 8px 10px; border-radius: 6px; background: #f6f9fa; white-space: pre-wrap; word-break: break-word; }
  img { display: block; margin-top: 6px; max-width: 100%; max-height: 260px; border: 1px solid #e2e8f0; border-radius: 6px; }
  .muted, .item.empty { color: #94a3b8; }
  @media print { body { padding: 0; } .bar { display: none; } .item { border-color: #cbd5e1; } }
</style></head><body>
  <div class="bar">
    <button type="button" onclick="window.print()">打印全部（按题号）</button>
    <button type="button" onclick="printFilled()">只打印有作答 / 草稿的题</button>
    <button type="button" onclick="window.close()">关闭</button>
    <span>共 ${items.length} 个答题项，其中 ${count} 项有作答或草稿</span>
  </div>
  <h1>${esc(title)}</h1>
  <p class="sub">${esc(subtitle)} · 草稿与思路按题号留存，不参与判分</p>
  ${blocks}
  <script>
    function printFilled() {
      document.querySelectorAll('.item.empty').forEach(function (node) { node.remove() });
      document.querySelector('.bar').remove();
      window.print();
    }
  </script>
</body></html>`)
  win.document.close()
  win.focus()
  return true
}
