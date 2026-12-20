#!/usr/bin/env node
// Lança uma versão (roteiro do CLAUDE.md, passos 1 a 6), de uma vez:
//   npm run lancar -- 2.0.0-beta.24 "o que mudou, para a mensagem do commit"
// Opções: --seco (só mostra o que faria) · --sem-e2e (pula os testes de interface) · --sem-push (faz os commits, não envia)
//
// O que ele faz:
//  1. confere a entrada do CHANGELOG ("### <versão> — título · data", no topo) e se está na branch main;
//  2. sobe a versão no package.json, no package-lock.json, no README, no CLAUDE.md e na linha "(atual: …)" do plano;
//  3. roda typecheck, testes do núcleo (e põe o número de testes no CLAUDE.md), build e testes de interface;
//  4. faz o commit "<versão>: <mensagem>", pull --rebase e push;
//  5. acrescenta "v<versão> <hash> <título>" em .github/versoes.txt, commit "Etiqueta v<versão>" e push;
//  6. diz o comando da etiqueta (a etiqueta não sai daqui: nem a publicação nem a nuvem podem enviar etiquetas).
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const [version, message] = args.filter((a) => !a.startsWith("--"));
const dry = flags.has("--seco");

const fail = (msg) => {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
};
const step = (msg) => console.log(`\n▸ ${msg}`);
const sh = (cmd, opts = {}) => {
  if (dry && !opts.read) return console.log(`  (seco) ${cmd}`), "";
  return execSync(cmd, { stdio: opts.read ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8" }) ?? "";
};
const edit = (file, fn, what) => {
  const before = readFileSync(file, "utf8");
  const after = fn(before);
  if (after === before) return console.log(`  ${file}: nada a mudar (${what})`);
  console.log(`  ${file}: ${what}`);
  if (!dry) writeFileSync(file, after);
};

if (!version || !/^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(version)) fail('Versão inválida. Uso: npm run lancar -- 2.0.0-beta.24 "o que mudou"');
if (!message || message.length < 10) fail("Falta a mensagem do commit dizendo o que mudou (nunca só \"Atualizações\" ou \"Correção\").");

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const old = pkg.version;
if (old === version) fail(`O package.json já está na ${version}.`);
const branch = sh("git rev-parse --abbrev-ref HEAD", { read: true }).trim();
if (branch !== "main" && !version.includes("beta")) console.log(`  aviso: branch ${branch} (a oficial sai de .github/oficial.txt)`);
if (branch !== "main" && version.includes("beta")) fail(`As BETA saem da main (você está em ${branch}).`);

step("CHANGELOG");
const changelog = readFileSync("CHANGELOG.md", "utf8");
const top = changelog.split("\n").find((l) => l.startsWith("### "));
const m = top?.match(/^### (\S+) — (.+?) · .+$/);
if (!m || m[1] !== version) fail(`A primeira entrada do CHANGELOG.md tem de ser "### ${version} — título · data" (achei: ${top ?? "nada"}).`);
const title = m[2].trim();
console.log(`  ${version} — ${title}`);

step(`Versão ${old} → ${version}`);
edit("package.json", (t) => t.replace(`"version": "${old}"`, `"version": "${version}"`), "version");
edit("package-lock.json", (t) => t.split(`"version": "${old}"`).join(`"version": "${version}"`), "version (2 lugares)");
edit("README.md", (t) => t.split(`**${old}**`).join(`**${version}**`), "versão em negrito");
edit("CLAUDE.md", (t) => t.split(`hoje **${old}**`).join(`hoje **${version}**`), "versão da BETA");
if (version.includes("beta")) edit("docs/plano-simolador.md", (t) => t.replace(/(\(atual: oficial [^;]+; BETA )[^;)]+/, `$1${version}`), "linha (atual: …)");
const rules = readFileSync("docs/regras-de-encaixe.md", "utf8").split("\n").find((l) => l.startsWith("Versão ")) ?? "";
if (!rules.includes(version)) console.log(`  aviso: o cabeçalho de docs/regras-de-encaixe.md não cita a ${version} (tudo bem se nenhuma regra mudou)`);

step("Conferência: typecheck, testes, build");
sh("npm run typecheck");
const out = dry ? "" : execSync("npx vitest run", { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
if (!dry) {
  const n = out.match(/Tests\s+(\d+) passed/)?.[1];
  if (!n || /failed/.test(out.split("\n").find((l) => l.includes("Tests ")) ?? "")) fail("Testes do núcleo falharam.\n" + out.slice(-2000));
  console.log(`  ${n} testes do núcleo passaram`);
  edit("CLAUDE.md", (t) => t.replace(/hoje \d+ testes, todos passando/, `hoje ${n} testes, todos passando`), `${n} testes`);
}
sh("npm run build");
if (!flags.has("--sem-e2e")) sh("npm run e2e");

step("Commit e envio");
sh("git add -A");
sh(`git commit -q -m ${JSON.stringify(`${version}: ${message}`)}`);
if (!flags.has("--sem-push")) sh("git pull -q --rebase origin main && git push -q origin HEAD:main");
const hash = dry ? "<hash>" : sh("git rev-parse --short HEAD", { read: true }).trim();

step("Etiqueta (versoes.txt)");
edit(".github/versoes.txt", (t) => `${t.replace(/\n?$/, "\n")}v${version} ${hash} ${title}\n`, `v${version} ${hash}`);
sh("git add .github/versoes.txt");
sh(`git commit -q -m "Etiqueta v${version}"`);
if (!flags.has("--sem-push")) sh("git push -q origin HEAD:main");

console.log(`
✓ ${version} lançada${dry ? " (seco: nada foi gravado)" : ""}.
  Acompanhe a publicação:  gh run watch
  Etiqueta (no computador do líder, ou pelo laço sobre versoes.txt):
    git tag -a v${version} ${hash} -m "siMOLAdor ${version} — ${title}" && git push origin v${version}
  Depois: copiar CHANGELOG e docs para o Drive da equipe e para o projeto "SiMOLAdor".${version.includes("beta") ? "" : "\n  Versão oficial: ponha o hash em .github/oficial.txt (plano §14)."}`);
