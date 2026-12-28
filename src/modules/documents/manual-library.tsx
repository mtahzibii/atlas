import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ChevronLeft, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { requireActor } from "@/modules/auth/service";
import { jalaliDate, persianDigits } from "@/lib/date";
import { ManualEditor } from "./manual-editor";
import { ManualContent } from "./manual-content";
import { manualIds, normalizeSearch, readManual } from "./manuals";

const library = "/documents?tab=manuals";
const guideUrl = (id: string, query: string) => library + "&guide=" + id + (query ? "&q=" + encodeURIComponent(query) : "");
const versionName = (revision: number) => revision ? "نسخهٔ " + persianDigits(revision) : "نسخهٔ پایه";

export async function ManualLibrary({ guide, query, revision }: { guide: string; query: string; revision?: string }) {
  if (guide) {
    const selected = revision === undefined ? undefined : /^(0|[1-9]\d*)$/.test(revision) ? Number(revision) : NaN;
    const manual = await readManual(guide, selected);
    if (!manual) notFound();
    const current = manual.versions[0];
    const currentUrl = guideUrl(guide, query);
    const canEdit = manual.revision === current && (await requireActor()).permissions.includes("documents.manage");
    const older = manual.versions.slice(1);
    const index = manual.sections.filter(section => section.title);
    const article = <><div className="panel flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
      <p>{versionName(manual.revision)} · {manual.revision === current ? "نسخهٔ معتبر" : "بایگانی"} · <time dateTime={manual.updatedAt.toISOString()}>{jalaliDate(manual.updatedAt)}</time> · Markdown</p>
      <Button asChild variant="outline"><a href={`/api/documents/manuals/${guide}?revision=${manual.revision}`}>دانلود فایل Markdown</a></Button>
      {manual.revision !== current && <Link className="text-primary underline" href={currentUrl}>مشاهدهٔ نسخهٔ معتبر</Link>}
    </div>
    <article className="panel min-w-0 space-y-6 p-4 sm:p-6">{index.length > 0 && <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">فهرست مطالب</summary><ul className="mt-2 grid gap-2 text-xs sm:grid-cols-2">{index.map(section => <li key={section.anchor}><a className="text-primary hover:underline" href={"#" + section.anchor}>{section.title}</a></li>)}</ul></details>}{manual.sections.map(s => {
          const Heading = s.depth === 2 ? "h2" : s.depth === 3 ? "h3" : "h4";
          return <section key={s.anchor} id={s.anchor} className="scroll-mt-20 space-y-3">{s.title && <Heading className={s.depth === 2 ? "border-b border-border pb-2 text-lg font-bold" : "text-base font-semibold"}>{s.title}</Heading>}<ManualContent lines={s.lines}/></section>;
        })}</article>
    {older.length > 0 && <details className="panel p-4"><summary className="cursor-pointer text-sm font-semibold">نسخه‌های بایگانی‌شده ({persianDigits(older.length)})</summary><ul className="mt-3 space-y-2 text-sm">{older.map(version => <li key={version}><Link className="text-primary underline" aria-current={version === manual.revision ? "page" : undefined} href={currentUrl + "&revision=" + version}>{versionName(version)}</Link></li>)}</ul></details>}</>;
    return <div dir="rtl" className="space-y-4">
      <Link href={library + (query ? "&q=" + encodeURIComponent(query) : "")} className="text-sm text-primary">بازگشت به فهرست راهنماها</Link>
      {canEdit ? <ManualEditor key={manual.id + "-" + manual.revision} id={manual.id} title={manual.title} filename={manual.filename} body={manual.body} revision={manual.revision} currentUrl={currentUrl}>{article}</ManualEditor> : <><header><h1 className="text-xl font-bold">{manual.title}</h1><p className="mt-1 break-all text-xs text-muted-foreground"><bdi>{manual.filename}</bdi></p></header>{article}</>}
    </div>;
  }
  const terms = normalizeSearch(query).split(" ").filter(Boolean);
  const manuals = await Promise.all(manualIds.map(id => readManual(id)));
  const items = manuals.flatMap(manual => {
    if (!manual) return [];
    const titleMatches = terms.every(term => normalizeSearch(manual.title + " " + manual.filename).includes(term));
    const matches = titleMatches ? [] : manual.sections.filter(section => {
      const haystack = normalizeSearch([manual.title, section.title, ...section.lines].join(" "));
      return terms.every(term => haystack.includes(term));
    });
    return titleMatches || matches.length ? [{ ...manual, matches }] : [];
  });
  return <section dir="rtl" className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-bold">راهنماهای فنی</h1>
      <Button asChild variant="outline"><Link href="/documents?tab=files">اسناد و فایل‌ها</Link></Button>
    </header>
    <form action="/documents" className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-4"><input type="hidden" name="tab" value="manuals"/><Input type="search" name="q" defaultValue={query} aria-label="جست‌وجو در راهنماها" placeholder="جست‌وجو در عنوان و متن راهنماها" className="w-full min-w-0 placeholder:text-xs placeholder:text-muted-foreground/75"/><Button className="min-w-24 sm:min-w-28" type="submit"><Search size={16}/>جست‌وجو</Button>{query && <Link href={library} className="col-span-2 text-xs text-primary">پاک کردن جست‌وجو</Link>}</form>
    {items.length > 0 ? <ul aria-label="فهرست راهنماهای فنی" className="panel divide-y divide-border overflow-hidden">{items.map(m => <li key={m.id} className="px-4 py-3">
      <Link className="flex items-center gap-3 text-sm hover:text-primary" href={guideUrl(m.id, query)}><BookOpen size={17} className="shrink-0 text-primary"/><span>{m.title}</span><ChevronLeft size={16} className="ms-auto"/></Link>
      {!!m.matches.length && <ul className="mt-2 flex flex-wrap gap-2 ps-7">{m.matches.map(s => <li key={s.anchor}><Link className="text-xs text-primary underline underline-offset-4" href={guideUrl(m.id, query) + "#" + s.anchor}>{s.title || "ابتدای راهنما"}</Link></li>)}</ul>}
    </li>)}</ul> : <p className="panel p-4 text-sm">راهنمایی برای «{query}» پیدا نشد.</p>}
  </section>;
}
