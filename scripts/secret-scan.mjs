import { execSync } from "node:child_process";
import fs from "node:fs";

const files = execSync("git ls-files", { encoding: "utf8" }).trim().split(/\r?\n/).filter(Boolean);
const forbiddenFiles = files.filter((f) => /(^|\/)\.env($|\.(?!example$))|\.(pem|key|crt)$/i.test(f));
if (forbiddenFiles.length) {
  console.error("Tracked env/key files detected:", forbiddenFiles.join(", "));
  process.exit(1);
}

const patterns = [
  { name: "mongodb_uri", re: /mongodb(\+srv)?:\/\/[^/\s"']+:[^@\s"']+@/i },
  { name: "aws_key", re: /AKIA[0-9A-Z]{16}/ },
  { name: "openai_key", re: /sk-[a-zA-Z0-9]{20,}/ },
  { name: "github_token", re: /ghp_[a-zA-Z0-9]{20,}/ },
  { name: "private_key", re: /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/ },
];

const hits = [];
for (const file of files) {
  if (/package-lock\.json$|\.(jpg|jpeg|png|avif|webp|svg|ico|woff2?)$/i.test(file)) continue;
  if (!fs.existsSync(file)) continue;
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const p of patterns) {
      if (p.re.test(line)) hits.push(`${p.name} at ${file}:${idx + 1}`);
    }
  });
}

if (hits.length) {
  console.error("Potential secrets found:\n" + hits.join("\n"));
  process.exit(1);
}
console.log(`Secret scan PASSED (${files.length} tracked files checked).`);
