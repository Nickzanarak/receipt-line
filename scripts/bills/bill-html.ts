import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Random, type Page, type Paper, type SampleBill, type Slip } from "./sample-bills";

const HANDWRITING = ["Itim", "Sriracha", "Mali"];
const INKS = ["#1b2f8a", "#20242c", "#273fa8"];
const DESKS = [
  "linear-gradient(120deg, #8a6a4c, #6d5139)",
  "linear-gradient(120deg, #55595f, #3c4045)",
  "linear-gradient(120deg, #c9c4ba, #a9a398)",
];

/** One sample bill as a web page, made to look like a phone photo unless it is a scan or a slip. */
export function billHtml(bill: SampleBill): string {
  const random = new Random(bill.seed);
  const content = pageHtml(bill, random);
  return `<!doctype html><html lang="th"><meta charset="utf-8">
<style>${fontFaces()}${CSS}</style>
${bill.photo === "scan" ? `<main class="scan">${content}</main>` : photo(content, bill.photo, random)}
</html>`;
}

/** Puts the paper on a desk: tilted, creased, unevenly lit, slightly out of focus. */
function photo(content: string, level: "normal" | "hard", random: Random): string {
  const much = level === "hard" ? 1 : 0.4;
  const swing = (max: number) => (random.next() < 0.5 ? -1 : 1) * random.between(0.5, 1) * max * much;
  const paper = [
    `transform: perspective(2200px) rotateX(${swing(14)}deg) rotateY(${swing(12)}deg) rotate(${swing(6)}deg)`,
    `filter: url(#creases) blur(${(0.9 * much).toFixed(2)}px) contrast(${1 - 0.3 * much})`,
  ].join(";");
  const shade = `linear-gradient(${random.int(0, 360)}deg, rgb(20 15 0 / ${0.5 * much}), transparent 70%)`;
  return `<main class="desk" style="background:${random.pick(DESKS)}">
<svg width="0" height="0"><filter id="creases">
<feTurbulence type="fractalNoise" baseFrequency="0.006" numOctaves="2" seed="${random.int(1, 9999)}"/>
<feDisplacementMap in="SourceGraphic" scale="${22 * much}"/></filter>
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8"/>
<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.5 0 0 0 -0.12"/></filter></svg>
<div class="papers" style="${paper}">${content}</div>
<div class="shade" style="background:${shade}"></div>
<div class="shade" style="filter:url(#grain);opacity:${0.5 * much}"></div>
</main>`;
}

function pageHtml({ page, stained, seed }: SampleBill, random: Random): string {
  switch (page.layout) {
    case "slip":
      return slipHtml(page.slip);
    case "notice":
      return noticeHtml(page);
    case "cash_bill":
      return page.papers.map((paper) => cashBillHtml(paper, seed, random)).join("");
    default:
      return page.papers.map((paper) => paperHtml(paper, page.layout, stained)).join("");
  }
}

function paperHtml(paper: Paper, layout: string, stained: boolean): string {
  const last = paper.summary.length - 1;
  return `<article class="${layout}">
<header><h1>${paper.vendor}</h1>${paper.vendorLines.map((line) => `<p>${line}</p>`).join("")}</header>
<h2>${paper.title}</h2>
<dl><dt>เลขที่</dt><dd>${paper.docNumber}</dd><dt>วันที่</dt><dd>${paper.date}</dd>
${paper.buyer ? `<dt>ลูกค้า</dt><dd>${[paper.buyer, ...(paper.buyerLines ?? [])].join("<br>")}</dd>` : ""}</dl>
<table class="items"><tr><th>รายการ</th><th>จำนวน</th><th>ราคา</th></tr>
${paper.items.map((item) => `<tr><td>${item.name}</td><td>${item.qty}</td><td>${item.amount}</td></tr>`).join("")}
</table>
<table class="summary">
${paper.summary
  .map(([label, amount], i) => {
    const stain = stained && i === last ? `<i class="stain"></i>` : "";
    return `<tr class="${/สุทธิ|ทั้งสิ้น|TOTAL/.test(label) ? "total" : ""}"><td>${label}</td><td>${amount}${stain}</td></tr>`;
  })
  .join("")}
</table>
<footer>${paper.footer.map((line) => `<p>${line}</p>`).join("")}</footer></article>`;
}

/** A printed form filled in by hand. */
function cashBillHtml(paper: Paper, seed: number, random: Random): string {
  const font = HANDWRITING[seed % HANDWRITING.length];
  const ink = INKS[seed % INKS.length];
  const hand = (text: string | number) =>
    `<b class="hand" style="font-family:${font};color:${ink};transform:rotate(${random.between(-3, 3).toFixed(1)}deg) translate(${random.int(-6, 6)}px,${random.int(-5, 3)}px)">${text}</b>`;
  const blanks = Math.max(0, 6 - paper.items.length);
  return `<article class="cash_bill">
<h2>${paper.title} <small>CASH SALE</small></h2>
<p class="number">เลขที่ <span>${paper.docNumber}</span></p>
<p>ร้าน ${hand(paper.vendor)}</p>
<p class="date">วันที่ ${hand(paper.date)}</p>
<table class="items"><tr><th>จำนวน</th><th>รายการ</th><th>จำนวนเงิน</th></tr>
${paper.items.map((item) => `<tr><td>${hand(item.qty)}</td><td>${hand(item.name)}</td><td>${hand(item.amount)}</td></tr>`).join("")}
${"<tr><td>&nbsp;</td><td></td><td></td></tr>".repeat(blanks)}
<tr class="total"><td></td><td>${paper.summary[0][0]}</td><td>${hand(paper.summary[0][1])}</td></tr></table>
<p>${paper.summary
    .slice(1)
    .map(([label, amount]) => hand(`${label} ${amount}`))
    .join(" &nbsp; ")}</p>
<footer>${paper.footer.map((line) => `<p>${line}</p>`).join("")}</footer></article>`;
}

function slipHtml(slip: Slip): string {
  return `<article class="slip">
<h1>${slip.bank}</h1><h2>โอนเงินสำเร็จ</h2><p>${slip.date}</p>
<dl><dt>จาก</dt><dd>${slip.from}<br><small>xxx-x-x4821-x</small></dd>
<dt>ไปยัง</dt><dd>${slip.to}<br><small>xxx-x-x7390-x</small></dd></dl>
<table><tr class="total"><td>จำนวนเงิน</td><td>${slip.amount} บาท</td></tr>
<tr><td>ค่าธรรมเนียม</td><td>${slip.fee} บาท</td></tr>
<tr><td>เลขที่รายการ</td><td>${slip.reference}</td></tr></table></article>`;
}

function noticeHtml({ title, lines }: Extract<Page, { layout: "notice" }>): string {
  return `<article class="notice"><h1>${title}</h1>${lines.map((line) => `<p>${line}</p>`).join("")}</article>`;
}

/** Fonts are put inside the page, so it looks the same on every computer. */
function fontFaces(): string {
  const { resolve } = createRequire(import.meta.url);
  const face = (family: string, weight: number) =>
    ["thai", "latin"].map((subset) => {
      const id = family.toLowerCase();
      const file = resolve(`@fontsource/${id}/files/${id}-${subset}-${weight}-normal.woff2`);
      const range = subset === "thai" ? "U+0E01-0E5B,U+200C-200D,U+25CC" : "U+0000-00FF,U+2000-206F";
      return `@font-face{font-family:${family};font-weight:${weight};unicode-range:${range};src:url(data:font/woff2;base64,${readFileSync(file).toString("base64")})}`;
    });
  return [face("Sarabun", 400), face("Sarabun", 700), ...HANDWRITING.map((f) => face(f, 400))]
    .flat()
    .join("");
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Sarabun;font-size:26px;line-height:1.45;color:#23211f}
main{display:block;position:relative;overflow:hidden}
.desk{width:1400px;min-height:1500px;display:grid;place-items:center;padding:110px 60px}
.papers{display:flex;gap:50px;align-items:flex-start}
.papers article{box-shadow:0 14px 40px rgb(0 0 0/.45)}
.shade{position:absolute;inset:0}
article{background:#fbfaf6;padding:44px 40px}
h1{font-size:36px;line-height:1.3}h2{font-size:28px;margin:16px 0}
td,th{padding:4px 6px;text-align:left;font-weight:400;vertical-align:top}
table{width:100%;border-collapse:collapse}
td:last-child,th:last-child{text-align:right;white-space:nowrap;position:relative}
dl{display:grid;grid-template-columns:auto 1fr;gap:2px 18px}
.total td{font-weight:700;font-size:1.2em}
.receipt{width:560px;color:#3a3836}
.receipt header,.receipt h2,.receipt footer{text-align:center}
.receipt .items{border-block:2px dashed #777;margin:16px 0}
.receipt footer{margin-top:24px}
.invoice{width:1080px;min-height:1400px}
.scan .invoice{width:100%;min-height:0}
.invoice h2{text-align:right;font-size:34px}
.invoice .items{margin:30px 0}
.invoice .items td,.invoice .items th{border:1px solid #888;padding:8px 12px}
.invoice .summary{width:62%;margin-left:auto}
.invoice footer{display:flex;justify-content:space-between;margin-top:90px}
.cash_bill{width:900px;background:#fdf6e3;color:#35508a}
.cash_bill h2{text-align:center;font-size:40px}
.cash_bill .number{text-align:right;color:#b3261e}
.cash_bill .date{text-align:right}
.cash_bill .items{margin:20px 0}
.cash_bill .items td,.cash_bill .items th{border:1px solid #6f83b5;height:58px}
.cash_bill footer{margin-top:50px;text-align:right}
.hand{display:inline-block;font-weight:400;font-size:38px;line-height:1.1}
.stain{position:absolute;inset:-26px -30px -30px -60px;border-radius:46% 54% 60% 40%;background:#3b2413;filter:blur(3px)}
.scan .slip{width:720px;padding:56px;background:linear-gradient(#e8f1fb,#fff 40%)}
.slip h2{color:#1c7c3c}.slip dl{margin:34px 0;font-size:30px}.slip td{padding:12px 0}
.notice{width:900px;text-align:center;font-size:44px;padding:90px 50px}.notice h1{font-size:72px}
`;
