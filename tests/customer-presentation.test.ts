import {describe,expect,it,vi} from "vitest";
import React,{createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {CustomerWebsite} from "../src/modules/customers/website";
import {unitStatuses,orderStatusNames} from "../src/modules/production/policy";
import {ProductionStatus} from "../src/modules/production/status-badge";
import {Button} from "../src/components/ui/button";
import {safeListHref} from "../src/lib/list-navigation";
import {CustomerActions} from "../src/modules/customers/actions";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.stubGlobal("React",React);

describe("customer and device presentation",()=>{
  it("uses a short external link and ignores invalid protocols",()=>{
    const view=(website:string)=>renderToStaticMarkup(createElement(CustomerWebsite,{name:"آزمایشی",website}));
    expect(view("https://example.org")).toContain('href="https://example.org"');
    expect(view("https://example.org")).toContain('>مشاهده');
    expect(view("javascript:alert(1)")).toBe("—");
    expect(view("")).toBe("—");
  });
  it("shows actions only when permitted",()=>{
    const row=(canManage:boolean,canDelete:boolean)=>renderToStaticMarkup(createElement(CustomerActions,{id:"1",name:"نمونه",href:"/customers/1",canManage,canDelete}));
    expect(row(false,false)).toContain('title="مشاهده جزئیات"');
    expect(row(false,false)).not.toContain('title="ویرایش مشتری"');
    expect(row(true,false)).toContain('title="ویرایش مشتری"');
    expect(row(true,false)).not.toContain('title="حذف مشتری"');
    expect(row(true,true)).toContain('title="حذف مشتری"');
  });
  it("keeps the catalog return destination constrained",()=>{
    expect(safeListHref("/catalog?tab=customers")).toBe("/catalog?tab=customers");
    expect(safeListHref("//example.org/catalog?tab=customers")).toBeNull();
  });
  it("distinguishes all production states and preserves shared colors across views",()=>{
    const backgrounds=new Set<string>();
    for(const status of new Set([...unitStatuses,...Object.keys(orderStatusNames)])){
      const render=(order:boolean)=>renderToStaticMarkup(createElement(ProductionStatus,{status,order}));
      const bg=(order:boolean)=>render(order).match(/\bbg-[a-z]+-\d+/)?.[0];
      expect(bg(false)).toBeTruthy();
      expect(bg(true)).toBe(bg(false));
      expect(backgrounds.has(bg(false)!)).toBe(false);
      backgrounds.add(bg(false)!);
      if(orderStatusNames[status]) expect(render(true)).toContain(orderStatusNames[status]);
    }
  });
  it("uses a success badge for delivered devices",()=>{
    const html=renderToStaticMarkup(createElement(ProductionStatus,{status:"DELIVERED"}));
    expect(html).toContain("تحویل‌شده به مشتری");
    expect(html).toContain("bg-emerald-50");
  });
  it("shares the Excel and PDF button styling",()=>{
    const styles=(variant:"export"|"pdf")=>renderToStaticMarkup(createElement(Button,{variant})).match(/class="([^"]+)"/)?.[1];
    expect(styles("pdf")).toContain("bg-blue-50");
    expect(styles("pdf")).toBe(styles("export"));
  });
});
