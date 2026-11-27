import fs from "node:fs";
import crypto from "node:crypto";
// One-time local secrets; never in source control. Existing values are preserved.
if(!fs.existsSync(".env")) throw new Error("Copy .env.example to .env and configure PostgreSQL first.");
let text = fs.readFileSync(".env","utf8");
for(const [key,value] of Object.entries({SEED_ADMIN_USERNAME:"admin",SEED_ADMIN_PASSWORD:`Atlas!${crypto.randomBytes(12).toString("hex")}`,SEED_DEMO_USERS:"true",SEED_DEMO_PASSWORD:`Demo!${crypto.randomBytes(12).toString("hex")}`})) {
  if(!new RegExp(`^${key}=.+$`,"m").test(text)) text += `\n${key}=${value}\n`;
}
fs.writeFileSync(".env",text,{mode:0o600});
console.log("Local seed configuration prepared. Existing passwords were preserved. Run npm run db:seed next.");
