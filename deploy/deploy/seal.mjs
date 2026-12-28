import fs from 'node:fs';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const [mode,src,dst,keyfile]=process.argv.slice(2);
const magic=Buffer.from('ATLAS140');
const files=['atlas.json.gz','storage.tar.gz','image.txt','SHA256SUMS'];
process.umask(0o077);
if(mode==='seal'){
  const key=randomBytes(32),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(magic);
  const data=files.map(f=>fs.readFileSync(path.join(src,f)).toString('base64'));
  const body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()]);
  assert(!fs.existsSync(dst)&&!fs.existsSync(keyfile));
  fs.writeFileSync(keyfile,key.toString('hex')+'\n',{flag:'wx'});
  fs.writeFileSync(dst,Buffer.concat([magic,iv,cipher.getAuthTag(),body]),{flag:'wx'});
}else if(mode==='open'){
  const key=Buffer.from(fs.readFileSync(keyfile??0,'utf8').trim(),'hex');
  const bytes=fs.readFileSync(src);
  assert(bytes.subarray(0,8).equals(magic));
  const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(8,20));
  d.setAAD(magic);d.setAuthTag(bytes.subarray(20,36));
  const data=JSON.parse(Buffer.concat([d.update(bytes.subarray(36)),d.final()]).toString());
  assert.equal(data.length,files.length);
  assert.equal(fs.readdirSync(dst).length,0);
  files.forEach((f,i)=>fs.writeFileSync(path.join(dst,f),Buffer.from(data[i],'base64'),{flag:'wx'}));
}else throw Error('Expected seal or open');
