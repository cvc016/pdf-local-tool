// Visual assets registry for tool + blog pages. Images live in assets/img/.
// Built into HTML by scripts/build.mjs. Captured by scripts/capture-visuals.mjs.

const ROOT = '../assets/img/';
const BLOG_ROOT = '../../assets/img/';

/** @typedef {{ src: string, alt: string, w: number, h: number, caption?: string }} Shot */

/** @type {Record<string, Shot[]>} */
export const TOOL_SHOTS = {
  'merge-pdf': [
    { src: 'merge-pdf-ui.webp', alt: 'PDF 合併工具畫面：已選兩個範例 PDF，可用拖曳調整合併順序', w: 960, h: 620, caption: '合併工具本機畫面（合成範例檔，不含個資）' },
    { src: 'merge-pdf-result.webp', alt: 'PDF 合併完成後顯示檔案數、總頁數與下載狀態', w: 960, h: 420, caption: '合併完成後可直接下載，檔案未上傳' },
  ],
  'split-pdf': [
    { src: 'split-pdf-ui.webp', alt: 'PDF 分割工具顯示頁面縮圖與頁碼範圍輸入', w: 960, h: 640, caption: '可依頁碼範圍或縮圖選頁分割' },
    { src: 'split-pdf-ranges.webp', alt: '輸入頁碼範圍 1-2,4 後準備分割 PDF 的畫面', w: 960, h: 520, caption: '範例：擷取第 1–2 頁與第 4 頁' },
  ],
  'delete-pdf-pages': [
    { src: 'delete-pdf-pages-ui.webp', alt: '刪除 PDF 頁面工具：縮圖上標記要刪除的空白頁', w: 960, h: 620, caption: '可手動標記或自動找出空白頁' },
  ],
  'rotate-pdf': [
    { src: 'rotate-pdf-ui.webp', alt: 'PDF 旋轉工具：單頁縮圖顯示旋轉控制按鈕', w: 960, h: 600, caption: '旋轉角度會寫入檔案，不是只改檢視方向' },
  ],
  'reorder-pdf-pages': [
    { src: 'reorder-pdf-pages-ui.webp', alt: 'PDF 頁面排序工具：拖曳縮圖調整頁面順序', w: 960, h: 600, caption: '拖曳縮圖即可重排頁面順序' },
  ],
  'jpg-to-pdf': [
    { src: 'jpg-to-pdf-ui.webp', alt: '圖片轉 PDF 工具：多張合成範例照片已加入清單', w: 960, h: 620, caption: '多張圖片可排序後合成一個 PDF' },
  ],
  'heic-to-pdf': [
    { src: 'heic-to-pdf-ui.webp', alt: 'HEIC 轉 PDF 工具頁面與上傳區域畫面', w: 960, h: 520, caption: 'HEIC 需瀏覽器原生支援（例如 Safari）' },
  ],
  'compress-pdf': [
    { src: 'compress-pdf-ui.webp', alt: 'PDF 壓縮工具選擇壓縮程度的畫面', w: 960, h: 560, caption: '可選不同壓縮程度，處理全程在瀏覽器內' },
    { src: 'compress-pdf-before-after.webp', alt: 'PDF 壓縮前後檔案大小對照示意（合成範例）', w: 960, h: 420, caption: '合成範例檔的壓縮前後對照（非真實個資文件）' },
  ],
  'pdf-to-jpg': [
    { src: 'pdf-to-jpg-ui.webp', alt: 'PDF 轉 JPG 工具：選擇頁面與輸出格式', w: 960, h: 600, caption: '可把 PDF 頁面轉成 JPG／PNG，多頁可打包 ZIP' },
  ],
  'add-page-numbers-to-pdf': [
    { src: 'add-page-numbers-ui.webp', alt: 'PDF 加頁碼工具：預覽頁碼位置與樣式選項', w: 960, h: 600, caption: '可選擇頁碼位置、格式與起始頁' },
  ],
  'compress-image': [
    { src: 'compress-image-ui.webp', alt: '圖片壓縮工具：已載入合成照片並顯示設定', w: 960, h: 640, caption: '支援指定目標大小與品質設定' },
    { src: 'compress-image-before-after.webp', alt: '圖片壓縮前後對照：左側原圖、右側壓縮後合成範例', w: 960, h: 480, caption: '壓縮前後對照（合成彩色圖，非真實照片）' },
  ],
  'image-converter': [
    { src: 'image-converter-ui.webp', alt: '圖片格式轉換工具：選擇輸出 PNG／JPG／WebP', w: 960, h: 600, caption: '本機互轉 PNG、JPG、WebP' },
  ],
  'resize-image': [
    { src: 'resize-image-ui.webp', alt: '圖片尺寸調整工具：設定最大邊長與預覽清單', w: 960, h: 600, caption: '可依最大邊長或指定寬高縮放' },
  ],
  'watermark-image': [
    { src: 'watermark-image-ui.webp', alt: '圖片加浮水印工具：斜向平鋪中文浮水印設定', w: 960, h: 620, caption: '支援中文浮水印文字與透明度' },
    { src: 'watermark-id-example.webp', alt: '標示「範例」的合成證件風格圖加上僅供申請使用浮水印', w: 800, h: 500, caption: '浮水印範例（合成圖，清楚標示「範例」，非真實證件）' },
  ],
  'qr-code-generator': [
    { src: 'qr-code-url.webp', alt: 'QR Code 產生器：網址類型即時預覽', w: 960, h: 560, caption: '靜態 QR Code，內容寫進圖檔本身' },
    { src: 'qr-code-wifi.webp', alt: 'Wi-Fi QR Code 產生畫面與預覽（範例 SSID）', w: 960, h: 560, caption: 'Wi-Fi QR 範例（示範用 SSID／密碼，非真實網路）' },
  ],
  'word-counter': [
    { src: 'word-counter-ui.webp', alt: '字數統計工具顯示字數、字元數與段落統計', w: 960, h: 520, caption: '貼上文字即可本機計算字數與字元數' },
  ],
  'password-generator': [
    { src: 'password-generator-ui.webp', alt: '隨機密碼產生器：長度與字元類型選項畫面', w: 960, h: 520, caption: '密碼在瀏覽器本機產生，不上傳' },
  ],
};

/** @type {Record<string, Shot[]>} */
export const BLOG_SHOTS = {
  'merge-pdf-on-phone': [
    { src: 'merge-pdf-ui.webp', alt: '手機也可用的 PDF 合併工具介面（桌面寬度示意）', w: 960, h: 620, caption: '合併介面示意：選檔、排序後下載' },
  ],
  'iphone-photos-to-pdf': [
    { src: 'jpg-to-pdf-ui.webp', alt: '圖片轉 PDF 清單與版面設定畫面', w: 960, h: 620, caption: '多張照片合成 PDF 的操作畫面' },
  ],
  'organize-scanned-pdf': [
    { src: 'delete-pdf-pages-ui.webp', alt: '刪除空白頁工具縮圖畫面，用於整理掃描檔', w: 960, h: 620, caption: '整理掃描檔：先標記空白頁' },
    { src: 'reorder-pdf-pages-ui.webp', alt: '頁面排序工具縮圖拖曳畫面', w: 960, h: 600, caption: '再調整頁面順序與方向' },
  ],
  'pdf-checklist-for-reimbursement-and-applications': [
    { src: 'merge-pdf-ui.webp', alt: '報帳文件合併成一份 PDF 的工具畫面', w: 960, h: 620, caption: '把收據與證明合併成一份再繳交' },
  ],
  'split-pdf-page-ranges': [
    { src: 'split-pdf-ranges.webp', alt: 'PDF 分割頁碼範圍輸入與縮圖選頁示意', w: 960, h: 520, caption: '用頁碼範圍擷取指定頁面' },
  ],
  'heic-to-pdf-on-windows': [
    { src: 'heic-to-pdf-ui.webp', alt: 'HEIC 轉 PDF 工具上傳區域畫面', w: 960, h: 520, caption: 'Windows 上若瀏覽器不支援 HEIC，需先轉 JPG' },
  ],
  'compress-pdf-under-size-limit': [
    { src: 'compress-pdf-before-after.webp', alt: 'PDF 壓縮前後檔案大小對照圖', w: 960, h: 420, caption: '壓縮前後對照（合成範例檔）' },
    { src: 'compress-pdf-ui.webp', alt: 'PDF 壓縮工具設定畫面', w: 960, h: 560, caption: '選擇壓縮程度後本機處理' },
  ],
  'pdf-to-jpg-for-line': [
    { src: 'pdf-to-jpg-ui.webp', alt: 'PDF 轉 JPG 後方便傳 LINE 的工具畫面', w: 960, h: 600, caption: '把 PDF 頁面存成圖片再分享' },
  ],
  'compress-photos-for-upload': [
    { src: 'compress-image-before-after.webp', alt: '照片壓縮前後對照圖（合成範例）', w: 960, h: 480, caption: '上傳前壓縮：前後對照' },
    { src: 'compress-image-ui.webp', alt: '圖片壓縮工具設定畫面', w: 960, h: 640, caption: '可指定目標檔案大小' },
  ],
  'png-jpg-webp-which-to-choose': [
    { src: 'image-converter-ui.webp', alt: '圖片格式轉換工具畫面，對應 PNG／JPG／WebP 互轉', w: 960, h: 600, caption: '三種格式可在本機互轉' },
  ],
  'strong-password-guide': [
    { src: 'password-generator-ui.webp', alt: '隨機密碼產生器畫面，對應強密碼教學', w: 960, h: 520, caption: '本機產生高強度密碼' },
  ],
  'id-card-copy-watermark': [
    { src: 'watermark-id-example.webp', alt: '身分證影本浮水印範例圖，圖上標示範例二字', w: 800, h: 500, caption: '浮水印寫法範例（合成圖，非真實證件）' },
    { src: 'watermark-image-ui.webp', alt: '圖片加浮水印工具操作畫面', w: 960, h: 620, caption: '在瀏覽器本機加上斜向浮水印' },
  ],
  'qr-code-never-expire': [
    { src: 'qr-code-url.webp', alt: '永久有效的靜態網址 QR Code 預覽', w: 960, h: 560, caption: '靜態 QR：內容寫進圖檔，不會因短網址到期失效' },
  ],
  'wifi-qr-code-for-shop': [
    { src: 'qr-code-wifi.webp', alt: '店家用 Wi-Fi QR Code 產生預覽（範例網路名稱）', w: 960, h: 560, caption: 'Wi-Fi QR 範例（示範用，非真實店家網路）' },
  ],
};

export function figureHtml(shot, prefix) {
  const src = prefix + shot.src;
  const cap = shot.caption ? `<figcaption>${shot.caption}</figcaption>` : '';
  return `<figure class="shot"><img src="${src}" alt="${shot.alt}" width="${shot.w}" height="${shot.h}" loading="lazy" decoding="async">${cap}</figure>`;
}

export function shotsBlock(shots, prefix) {
  if (!shots || !shots.length) return '';
  if (shots.length === 2) {
    return `<div class="shot-row">${shots.map((s) => figureHtml(s, prefix)).join('')}</div>`;
  }
  return shots.map((s) => figureHtml(s, prefix)).join('\n');
}

export function toolShotsHtml(slug) {
  return shotsBlock(TOOL_SHOTS[slug], ROOT);
}

export function blogShotsHtml(slug) {
  return shotsBlock(BLOG_SHOTS[slug], BLOG_ROOT);
}
