// Metadata lives in the streamed body, not size-limited HTTP headers. Blob keeps
// large files out of the application's JavaScript buffers in the browser.
export const metadataLimit = 65536;
export function frameFile(file: Blob, metadata: Record<string, string | number>) {
  const prefix = new TextEncoder().encode(JSON.stringify(metadata));
  if (prefix.length > metadataLimit) throw new Error("مشخصات فایل بیش از حد طولانی است.");
  return { body: new Blob([prefix, file]), bytes: prefix.length };
}
