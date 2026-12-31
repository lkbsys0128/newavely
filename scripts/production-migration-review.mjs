import { execFileSync } from "node:child_process";
import { migrationPlan, migrationsFromDisk } from "./role-lab-migrations.mjs";
import { validateMigrationChanges } from "./role-lab-review.mjs";

// Credential-free: only checks the proposed merge tree, never connects to either DB.
// Authorization to execute production SQL remains a separate, manual operation.
const base = process.env.MIGRATION_PR_BASE;
if (!/^[0-9a-f]{40}$/.test(base ?? "")) throw new Error("Expected PR base SHA");
const diff = execFileSync("git", ["diff", "--no-renames", "--name-status", "-z", base, "HEAD", "--", "db/"],
  { encoding: "utf8" });
const parts = diff.split("\0");
const changes = [];
for (let i = 0; i < parts.length - 1; i += 2) changes.push([parts[i], parts[i + 1].slice(3)]);
const checked = validateMigrationChanges(migrationPlan(migrationsFromDisk()), changes);
console.log("Checked append-only DB migrations, generated guards and transaction boundaries: " + checked.length);
