// Older sales sheets store a model and an editorial comment in the same cell.
export function technicalSpec(row:{partName?:string|null;notes?:string|null}) {
  return (row.partName?.trim() || row.notes || "").split(" · ",1)[0].trim();
}
