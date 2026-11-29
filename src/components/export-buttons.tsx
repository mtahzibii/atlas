import { FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ExportButtons({ excelHref, pdfHref }: { excelHref: string; pdfHref: string }) {
  return <div className="mr-auto flex flex-wrap items-center gap-2 print:hidden">
    <Button asChild variant="export"><a href={excelHref}><FileSpreadsheet size={16}/>خروجی Excel</a></Button>
    <Button asChild variant="pdf"><a href={pdfHref}><FileText size={16}/>خروجی PDF</a></Button>
  </div>;
}
