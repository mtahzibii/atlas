import {suggestedNode,type PartNode} from "./nodes";
import {extraRowKey,type PlanRow} from "./policy";

// A shared LOM row may originally alternate between A and B. Split it once,
// keeping a map of old slots so unsubmitted serials follow their own node.
export function splitNodePlan(rows:PlanRow[], installed:Set<string>){
  const origins=new Map<string,string[]>(),locked=new Set<string>();
  const result=rows.flatMap(row=>{
    if(row.node || !row.quantity)return [{...row,node:row.node??"shared" as PartNode}];
    const slots=new Map<PartNode,string[]>();
    for(let i=0;i<row.quantity;i++){
      const n=suggestedNode(row.quantity,i);
      if(!slots.has(n))slots.set(n,[]);
      slots.get(n)!.push(row.key+":"+i);
    }
    if(slots.size>1&&installed.has(row.key)){
      locked.add(row.key);
      return [row];
    }
    return Array.from(slots,([node,keys],index)=>{
      const key=index===0?row.key:extraRowKey();
      origins.set(key,keys);
      return {...row,key,node,quantity:keys.length};
    });
  });
  return {rows:result,origins,locked};
}

export function remapDrafts<T>(drafts:Record<string,T>,plan:{key:string;quantity:number}[],origins:Map<string,string[]>){
  const next:Record<string,T>={};
  for(const row of plan){
    const from=origins.get(row.key);
    for(let i=0;i<row.quantity;i++){
      const target=row.key+":"+i;
      const source=from?from[i]:target;
      if(source&&drafts[source])next[target]=drafts[source];
    }
  }
  return next;
}
