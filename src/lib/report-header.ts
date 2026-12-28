import type ExcelJS from "exceljs";
import { persianDigits } from "./date";
export const excelFont = { name: "Vazirmatn", size: 12 } as const;

export function applyExcelFont(sheet: ExcelJS.Worksheet) {
  sheet.eachRow(row => {
    row.eachCell(cell => {
      cell.font = { ...cell.font, ...excelFont };
    });
  });
}

export function brandReport(sheet: ExcelJS.Worksheet, details: { count: number; filters: string[]; generatedAt?: Date }){
  const columns=sheet.columnCount;
  const generatedAt = new Intl.DateTimeFormat("fa-IR", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Tehran" }).format(details.generatedAt ?? new Date());
  const filters = details.filters.length ? details.filters.join(" · ") : "همه رکوردها";
  sheet.insertRows(1,[
    ["HPDS | شرکت پردازش و ذخیره سازی سریع داده"],
    ["واحد تولید"],
    [`${sheet.name} — ${generatedAt} · ${persianDigits(details.count)} ردیف\nفیلترهای اعمال‌شده · ${filters}`],
  ]);
  for(let i=1;i<=3;i++){sheet.mergeCells(i,1,i,columns);const row=sheet.getRow(i);row.height=25;row.font={bold:true,color:{argb:i===1?"FFFFFFFF":"FF182230"},...excelFont};row.alignment={horizontal:"center",vertical:"middle"};if(i===1)row.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF276E65"}};}
  sheet.getRow(3).height = 52;
  sheet.getRow(3).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  sheet.getRow(4).font={bold:true};sheet.getRow(4).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFE9F3F1"}};
  applyExcelFont(sheet);
  sheet.views=[{rightToLeft:true,state:"frozen",ySplit:4}];sheet.autoFilter={from:{row:4,column:1},to:{row:4,column:columns}};
}
