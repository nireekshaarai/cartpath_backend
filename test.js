import driver from "./db.js";

try {
  await driver.verifyConnectivity();
  console.log("✅ Connected to CognoDB successfully!");
} catch (err) {
  console.error("❌ Connection failed:", err.message);
} finally {
  await driver.close();
}