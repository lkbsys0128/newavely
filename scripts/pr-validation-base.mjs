import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// A rerun can have an older event base than the GitHub merge ref it tests.
// Only advance along main and only for the exact PR head in the event.
export function validationBase(base, head, git) {
  const valid = sha => typeof sha === "string" && /^[a-f0-9]{40}$/.test(sha);
  if (!valid(base) || !valid(head)) throw new Error("Invalid pull request revisions");
  const parents = git(["show", "-s", "--format=%P", "HEAD"]).trim().split(" ");
  if (parents.length !== 2 || !valid(parents[0]) || parents[1] !== head) {
    throw new Error("Checkout does not match the pull request merge");
  }
  if (parents[0] !== base) git(["merge-base", "--is-ancestor", base, parents[0]]);
  return parents[0];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = validationBase(process.env.EVENT_BASE, process.env.EVENT_HEAD,
    args => execFileSync("git", args, { encoding: "utf8" }));
  console.log("base=" + base);
}
