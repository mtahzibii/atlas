import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import path from "node:path";

// All four file stores use UUID .bin names. Historical workflow document
// versions refer to the legacy file instead of their own version ID.
export async function verifyStorage(client, root="storage"){
  let total=0,bad=0;
  for(const [table,folder] of [["ProductionOrderFile","order-forms"],["TestLogFile","test-logs"],["WorkflowFile","workflow"],["DocumentVersion","documents"]]){
    const {rows}=await client.query('SELECT id,size,sha256'+(table==="DocumentVersion"?',"storageArea","legacyFileId"':'')+' FROM "'+table+'"');
    let failures=0;
    for(const entry of rows){
      const legacy=entry.storageArea==="WORKFLOW";
      const directory=legacy?"workflow":folder;
      const id=legacy?entry.legacyFileId:entry.id;
      try {
        if(typeof id!=="string"||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))throw Error("Invalid file ID");
        if(table==="DocumentVersion"&&!["DOCUMENT","WORKFLOW"].includes(entry.storageArea))throw Error("Invalid storage area");
        const filename=path.join(root,directory,id+".bin");
        const info=await stat(filename);
        if(!info.isFile()||info.size!==Number(entry.size))throw Error("Size mismatch");
        const hash=createHash("sha256");
        for await(const bytes of createReadStream(filename))hash.update(bytes);
        if(hash.digest("hex")!==entry.sha256.toLowerCase())throw Error("Hash mismatch");
      } catch { failures++; }
    }
    total+=rows.length; bad+=failures;
    console.log(table+": "+rows.length+" file references; "+failures+" invalid or missing");
  }
  if(bad)throw Error(bad+" stored file references failed validation; verify source backup before opening the service.");
  return total;
}
