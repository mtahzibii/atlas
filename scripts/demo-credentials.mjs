import "dotenv/config";
console.log("Admin username:",process.env.SEED_ADMIN_USERNAME??"admin");
console.log("Admin initial password:",process.env.SEED_ADMIN_PASSWORD??"NOT CONFIGURED");
if(process.env.SEED_DEMO_USERS === "true") {
  console.log("Demo usernames: manager, technician, hardware, software, support, warehouse");
  console.log("Demo initial password:",process.env.SEED_DEMO_PASSWORD??"NOT CONFIGURED");
}
console.log("These are initial seed credentials. Seed does not reset an existing user's password. Do not share this output.");
