import ExcelJS from "exceljs";
import { normalizePartNumber } from "./schemas";
import { importPlanSchema, type ImportPlan, type ImportIssue } from "./import-schema";

export const cleanText = (value: string) => value.replace(/\s+/g, " ").trim().replace(/Chenbero/gi, "Chenbro");
export function categoryName(value: string) {
  const text = cleanText(value);
  if (/^ram$|^dram$/i.test(text)) return "RAM";
  if (/^motherboard$/i.test(text)) return "Motherboard";
  if (/^raid controller$/i.test(text)) return "RAID Controller";
  if (/^fc card$/i.test(text)) return "FC Card";
  if (/^iscsi card$/i.test(text)) return "iSCSI Card";
  if (/^ssd for (data|cache)$/i.test(text)) return "SSD for Data / Cache";
  return text;
}
function cellText(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value && typeof value === "object" && ("formula" in value || "sharedFormula" in value)) throw new Error("فرمول اکسل مجاز نیست؛ مقدار ثابت وارد کنید.");
  return cleanText(cell.text);
}
async function workbook(bytes: Buffer) {
  if (bytes.byteLength > 1024 * 1024) throw new Error("حجم هر فایل اکسل باید کمتر از یک مگابایت باشد.");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as unknown as Parameters<typeof book.xlsx.load>[0]);
  if (book.worksheets.length > 100 || book.worksheets.some(s => s.rowCount > 4000 || s.columnCount > 50)) throw new Error("تعداد شیت، ردیف یا ستون فایل بیش از حد مجاز است.");
  return book;
}

export async function parseProjectExcel(productsBytes: Buffer, componentsBytes: Buffer): Promise<ImportPlan> {
  const [productsBook, componentsBook] = await Promise.all([workbook(productsBytes), workbook(componentsBytes)]);
  const plan: ImportPlan = { products: [], rows: [], excluded: [] };
  let section = "";
  const sheet = productsBook.worksheets[0];
  if (!sheet || !/Product Part No/i.test(cellText(sheet.getCell(1, 1)))) throw new Error("ستون اول فایل محصولات باید Product Part No باشد.");
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const raw = cellText(row.getCell(1)), name = cellText(row.getCell(2)), description = cellText(row.getCell(3));
    if (!raw) return;
    if (raw === name || /^(Drives|RapidStore Drives|DRAM|IO Module|License|Support)$/i.test(raw)) { section = raw; return; }
    const pn = normalizePartNumber(raw);
    const family = /^PBH-[ABC]\d/.test(pn) ? "SAB-HB" : /^PDT-[ABC]\d/.test(pn) ? "SAB-DT" : /^PBA-[ABC]\d/.test(pn) ? "SAB-AF" : /^(PE|DE)-/.test(pn) ? "Enclosure" : null;
    const source = `${sheet.name}:${number}`;
    if (family) {
      plan.products.push({ partNumber: pn, name: name || pn, description, family, unitType: family === "Enclosure" ? "DAE" : "DPE", chassisBrand: /SuperMicro/i.test(description) ? "SuperMicro" : /Chenbro/i.test(description) ? "Chenbro" : /Gooxi/i.test(description) ? "Gooxi" : "", controllerModel: /9361/i.test(description) ? "MegaRAID SAS 9361-8i" : "", source, skip: false });
    } else if (/^(Drives|RapidStore Drives|DRAM|IO Module)$/i.test(section)) {
      const category = section === "DRAM" ? "RAM" : section === "IO Module" ? /Fiber/i.test(name) ? "FC Card" : "iSCSI Card" : /Operating System/i.test(name) ? "SSD for OS" : /HDD/i.test(name) ? "HDD" : "SSD for Data / Cache";
      plan.rows.push({ productPartNumber: "", category, name: name || pn, partNumber: pn, quantity: 0, variable: false, optional: true, notes: description, alternativeName: "", alternativePartNumber: "", source, skip: false });
    } else plan.excluded.push(`${source}: ${raw} — کالای نرم‌افزاری، خدمت یا ردیف غیرتولیدی`);
  });
  for (const sheet of componentsBook.worksheets) {
    const productPartNumber = normalizePartNumber(sheet.name);
    if (!/Product Name/i.test(cellText(sheet.getCell(1, 2))) || !/Part Number/i.test(cellText(sheet.getCell(1, 4)))) throw new Error(`سرستون‌های شیت ${sheet.name} معتبر نیستند.`);
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      const category = categoryName(cellText(row.getCell(2)));
      if (!category) return;
      const name = cellText(row.getCell(3)), partNumber = normalizePartNumber(cellText(row.getCell(4))), rawQuantity = cellText(row.getCell(5)), notes = cellText(row.getCell(6));
      const source = `${sheet.name.trim()}:${number}`;
      if (/already included/i.test(notes)) { plan.excluded.push(`${source}: ${category} — داخل شاسی`); return; }
      const variable = !partNumber && /^(FC Card|iSCSI Card|SSD for Data \/ Cache|HDD)$/i.test(category);
      // Ambiguous quantities are preserved in notes and require operator correction.
      const quantity = rawQuantity === "" ? variable ? 0 : -1 : /^\d+$/.test(rawQuantity) ? Number(rawQuantity) : -1;
      plan.rows.push({ productPartNumber, category, name, partNumber, quantity, variable, optional: /optional/i.test(notes) || quantity === 0, notes: rawQuantity && quantity < 0 ? `${notes}؛ تعداد منبع: ${rawQuantity}` : notes, alternativeName: cellText(row.getCell(7)), alternativePartNumber: normalizePartNumber(cellText(row.getCell(8))), source, skip: false });
    });
  }
  return importPlanSchema.parse(plan);
}

export function inspectImport(input: unknown): { plan: ImportPlan; issues: ImportIssue[] } {
  const plan = importPlanSchema.parse(input);
  const issues: ImportIssue[] = [];
  const issue = (severity: ImportIssue["severity"], source: string, message: string) => issues.push({ severity, source, message });
  const products = new Set<string>();
  for (const product of plan.products) {
    product.partNumber = normalizePartNumber(product.partNumber);
    product.name = cleanText(product.name);
    if (product.skip) continue;
    if (!product.partNumber || !product.name.trim() || !/^[\x20-\x7E]+$/.test(product.name)) issue("error", product.source, "پارت‌نامبر و نام انگلیسی محصول الزامی است.");
    if (products.has(product.partNumber)) issue("error", product.source, "پارت‌نامبر محصول تکراری است.");
    products.add(product.partNumber);
    if ((product.family === "Enclosure") !== (product.unitType === "DAE")) issue("error", product.source, "خانواده و نوع محصول سازگار نیستند.");
  }
  const parts = new Map<string, { category: string; name: string }>();
  for (const row of plan.rows) {
    row.category = categoryName(row.category); row.partNumber = normalizePartNumber(row.partNumber); row.productPartNumber = normalizePartNumber(row.productPartNumber); row.alternativePartNumber = normalizePartNumber(row.alternativePartNumber);
    row.name = cleanText(row.name); row.alternativeName = cleanText(row.alternativeName);
    if (row.skip) { issue("warning", row.source, "این ردیف با انتخاب کاربر وارد نمی‌شود؛ LOM محصول ممکن است ناقص باشد."); continue; }
    if (!row.category) issue("error", row.source, "نام دسته الزامی است.");
    if (row.productPartNumber && !products.has(row.productPartNumber)) issue("error", row.source, "محصول این شیت در فهرست محصولات انتخاب‌شده نیست؛ ردیف را کنار بگذارید یا محصول را اصلاح کنید.");
    if (!row.variable && !row.partNumber || row.partNumber && !row.name) issue("error", row.source, "قطعه مشخص به نام و پارت‌نامبر نیاز دارد؛ ردیف ثابت نمی‌تواند بدون قطعه باشد.");
    if (!Number.isInteger(row.quantity) || row.quantity < 0 || row.quantity > 10000 || (!row.optional && row.quantity === 0)) issue("error", row.source, "تعداد نامعتبر یا مبهم است؛ تعداد صحیح را از منبع تأییدشده وارد کنید.");
    if (row.alternativePartNumber && !row.alternativeName) issue("error", row.source, "نام قطعه جایگزین الزامی است.");
    if (row.partNumber && row.partNumber === row.alternativePartNumber) issue("error", row.source, "قطعه جایگزین با قطعه اصلی یکسان است.");
    for (const [pn, name] of [[row.partNumber, row.name], [row.alternativePartNumber, row.alternativeName]]) if (pn) {
      const previous = parts.get(pn);
      if (previous && previous.category !== row.category) issue("error", row.source, `دسته پارت‌نامبر ${pn} با ردیف دیگری تفاوت دارد.`);
      else if (previous && previous.name !== name) issue("warning", row.source, `نام ${pn} در چند ردیف متفاوت است؛ اولین نام استفاده می‌شود.`);
      else parts.set(pn, { category: row.category, name });
    }
  }
  for (const pn of products) if (!plan.rows.some(r => !r.skip && r.productPartNumber === pn)) issue("warning", pn, "این محصول بدون LOM وارد می‌شود؛ شیت قطعات ارائه نشده یا همه ردیف‌ها کنار گذاشته شده‌اند.");
  if (![...products].length) issue("error", "محصولات", "حداقل یک مدل محصول را انتخاب کنید.");
  for (const family of ["SANGold", "SAB-VR"]) if (!plan.products.some(p => p.family === family)) issue("warning", family, "در فایل‌های منبع محصول و LOM برای این خانواده ارائه نشده است.");
  return { plan, issues };
}
