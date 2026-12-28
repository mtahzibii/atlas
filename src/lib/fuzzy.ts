import { normalizeSearch } from "@/modules/documents/policy";
// Full edit distance for customer lookup; ranking never changes the selected ID.
export function editDistance(a: string, b: string) {
  const left = Array.from(normalizeSearch(a)), right = Array.from(normalizeSearch(b));
  let previous = Array.from({ length: right.length + 1 }, (_, i) => i);
  left.forEach((char, i) => { const next = [i + 1]; right.forEach((other, j) => { next[j + 1] = Math.min(next[j] + 1, previous[j + 1] + 1, previous[j] + Number(char !== other)); }); previous = next; });
  return previous[right.length];
}
export function searchScore(label: string, query: string, tolerance = 0) {
  const text = normalizeSearch(label), q = normalizeSearch(query);
  if (!q) return 0;
  if (text.includes(q)) return text.startsWith(q) ? 0 : 1;
  const words = q.split(/\s+/);
  if (words.every(word => text.includes(word))) return 2;
  if (!tolerance) return Infinity;
  const score = Math.min(editDistance(text, q), ...text.split(/\s+/).map(word => editDistance(word, q)));
  return score <= Math.min(tolerance, Math.max(0, q.length - 1)) ? score + 3 : Infinity;
}
