import path from "node:path";
export function attachmentName(name: string) { return encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); }
export function safeLogName(name: string) {
  const safe = Array.from(name.replace(/\\/g, "/").split("/").pop()!.normalize("NFKC").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, "_").replace(/[. ]+$/, "")).slice(0, 180).join("");
  if (!safe || safe === "." || safe === "..") throw new Error("نام فایل معتبر نیست.");
  return safe;
}
export function logMime(name: string, head: Buffer): string {
  const ext = path.extname(name).toLowerCase();
  const starts = (hex: string) => head.subarray(0, hex.length / 2).toString("hex") === hex;
  const known: Record<string, [string, boolean]> = {
    ".pdf": ["application/pdf", head.subarray(0, 5).toString() === "%PDF-"],
    ".png": ["image/png", starts("89504e470d0a1a0a")], ".jpg": ["image/jpeg", starts("ffd8ff")], ".jpeg": ["image/jpeg", starts("ffd8ff")],
    ".zip": ["application/zip", starts("504b0304") || starts("504b0506")], ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", starts("504b0304")],
    ".rar": ["application/vnd.rar", starts("526172211a07")], ".tif": ["image/tiff", starts("49492a00") || starts("4d4d002a")], ".tiff": ["image/tiff", starts("49492a00") || starts("4d4d002a")],
  };
  if (known[ext]) { if (!known[ext][1]) throw new Error("محتوای فایل با پسوند آن سازگار نیست."); return known[ext][0]; }
  if ([".txt", ".log", ".csv", ".json"].includes(ext)) { if (head.includes(0)) throw new Error("فایل لاگ متنی حاوی محتوای باینری است."); return "text/plain"; }
  // Unknown formats are retained only as authenticated, non-inline binary downloads.
  return "application/octet-stream";
}
