import {describe,expect,it,vi} from "vitest";
import React,{createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {pageWindow,TablePagination} from "../src/components/ui/pagination";
import {ProductionActions} from "../src/modules/production/row-actions";

vi.stubGlobal("React",React);

describe("numbered navigation",()=>{
  it("uses the first five numbers and last page, sliding at the middle",()=>{
    expect(pageWindow(1,10)).toEqual([1,2,3,4,5,"gap",10]);
    expect(pageWindow(8,16)).toEqual([1,"gap",7,8,9,"gap",16]);
    expect(pageWindow(10,10)).toEqual([1,"gap",6,7,8,9,10]);
    for(let n=1;n<40;n++)for(let p=1;p<=n;p++){
      const values=pageWindow(p,n).filter(x=>x!=="gap");
      expect(values).toContain(p);
      expect(values).toEqual([...new Set(values)].sort((a,b)=>a-b));
    }
  });
  it("preserves query parameters and marks the active page",()=>{
    const html=renderToStaticMarkup(createElement(TablePagination,{page:1,total:98,size:10,onSizeChange:()=>{},href:(p:number)=>"/units?family=SANGold&page="+p}));
    expect(html).toContain("family=SANGold&amp;page=10");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("صفحه قبل");
    expect(html).toContain("صفحه بعد");
  });
  it("limits edit and removal by permissions and record status",()=>{
    const row=(status:string,admin:boolean)=>renderToStaticMarkup(createElement(ProductionActions,{kind:"units",id:"u",status,returnTo:"/units?page=3",canManage:admin,canDelete:admin}));
    expect(row("WAITING",true)).toContain("edit=1");
    expect(row("WAITING",true)).toContain("returnTo=%2Funits%3Fpage%3D3");
    expect(row("DELIVERED",true)).not.toContain("edit=1");
    expect(row("WAITING",false)).not.toContain("حذف دستگاه");
    expect(row("WAITING",false)).not.toContain("edit=1");
  });
});
