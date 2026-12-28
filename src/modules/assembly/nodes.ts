export const nodeLabels={A:"Node A",B:"Node B",shared:"مشترک",unknown:"نامشخص"};
export type PartNode=keyof typeof nodeLabels;
export type Locations=Record<string,PartNode[]>;
export function isSanGold(value:unknown){
  const p=value as {partNumber?:string;family?:string}|null;
  return /^SG/i.test(p?.partNumber?.trim()??"") || /^san[ -]?gold$/i.test(p?.family?.trim()??"");
}
export function suggestedNode(quantity:number,slot:number):PartNode{
  return quantity===1?"shared":quantity%2?"unknown":slot%2?"B":"A";
}
export function partNumberText(value?:string|null){
  const text=value?.trim();
  return !text || /^(?:[*—.\s-]+|ندارد\.?|N\/A)$/i.test(text)?"—":text;
}
