import { Fragment, type ReactNode } from "react";

function inline(line: string): ReactNode[] {
  const tokens = line.split(/(!?\[[^\]\n]+\]\([^)\s]+\)|<br>)/g);
  return tokens.map((token, i) => {
    if (token === "<br>") return <br key={i}/>;
    const match = /^(!?)\[(.+)\]\((.+)\)$/.exec(token);
    if (!match) return token.replaceAll("&#124;", "|");
    const [, image, label, href] = match;
    if (image && /^\/api\/documents\/manual-assets\/[a-z-]+\/image\d+\.png$/.test(href)) {
      return <a key={i} href={href} target="_blank" rel="noreferrer"><img loading="lazy" src={href} alt={label} className="my-3 max-h-[34rem] max-w-full rounded-lg border border-border object-contain"/></a>;
    }
    if (!image && /^https?:\/\//i.test(href)) return <a key={i} href={href} className="text-primary underline underline-offset-4">{label}</a>;
    return label;
  });
}

export function ManualContent({ lines }: { lines: string[] }) {
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const start = i;
    const line = lines[i++].trim();
    if (!line) continue;
    if (line === "~~~") {
      const code: string[] = [];
      while (i < lines.length && lines[i] !== "~~~") code.push(lines[i++]);
      i++;
      blocks.push(<pre key={start} dir="ltr" className="max-w-full overflow-x-auto rounded-lg bg-slate-900 p-4 text-left text-xs leading-6 text-slate-100"><code>{code.join("\n")}</code></pre>);
    } else if (line.startsWith("| ")) {
      const rows = [line];
      while (i < lines.length && lines[i].startsWith("| ")) rows.push(lines[i++]);
      const cells = (row: string) => row.slice(1, -1).split("|").map(cell => cell.trim());
      blocks.push(<div key={start} className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-start text-xs leading-6"><thead><tr>{cells(rows[0]).map((cell, index) => <th key={index} scope="col" dir="auto" className="bg-muted px-3 py-2">{inline(cell)}</th>)}</tr></thead><tbody>{rows.slice(2).map((row, index) => <tr key={index} className="border-t border-border even:bg-muted/30">{cells(row).map((cell, col) => <td key={col} dir="auto" className="px-3 py-2 align-top">{inline(cell)}</td>)}</tr>)}</tbody></table></div>);
    } else if (line.startsWith("- ")) {
      const items = [line.slice(2)];
      while (i < lines.length) {
        if (!lines[i].trim()) { i++; continue; }
        if (!lines[i].startsWith("- ")) break;
        items.push(lines[i++].slice(2));
      }
      blocks.push(<ul key={start} className="list-disc space-y-1 ps-5">{items.map((item, index) => <li key={index}>{inline(item)}</li>)}</ul>);
    } else {
      blocks.push(<p dir="auto" key={start}>{inline(line)}</p>);
    }
  }
  return <div className="min-w-0 space-y-3 break-words text-sm leading-8">{blocks.map((block, index) => <Fragment key={index}>{block}</Fragment>)}</div>;
}
