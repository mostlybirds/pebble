import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { checkRules } from "../check/command.js";
import { readFiles } from "../check/files.js";
import { readGitHub } from "../check/github.js";

const run = promisify(execFile);

export async function clone(name, folder) {
  const signIn = [
    "-c",
    "credential.helper=",
    "-c",
    "credential.helper=!gh auth git-credential",
  ];
  const url = `https://github.com/${name}.git`;
  const options = ["clone", "--quiet", "--bare", "--depth=1", url, folder];
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  await run("git", [...signIn, ...options], { env, timeout: 120_000 });
}

export async function listRepos(github, { organization, account }) {
  const list = organization
    ? `orgs/${organization}/repos?`
    : "user/repos?affiliation=owner,collaborator&";
  const repos = [];
  for (let page = 1; ; page += 1) {
    const path = `${list}per_page=100&page=${page}`;
    const { body, reason } = await github(path);
    if (reason) throw new Error(`${reason}.`);
    repos.push(...body);
    if (body.length < 100) break;
  }
  if (organization) return repos;
  const isTheirs = ({ owner }) =>
    owner.login.toLowerCase() === account.toLowerCase();
  return repos.filter(isTheirs);
}

async function readClone(name, copy) {
  const folder = mkdtempSync(join(tmpdir(), "pebble-"));
  try {
    await copy(name, folder);
    const files = readFiles(folder);
    return { files, clean: () => remove(folder) };
  } catch {
    remove(folder);
    const reason =
      "GitHub didn't send this repo's files. Make sure your access covers its contents, then run this again";
    return { files: { reason }, clean: () => {} };
  }
}

function remove(folder) {
  rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
}

export async function inspect(repo, { ids, exceptions }, { github, copy }) {
  const { files, clean } = await readClone(repo.full_name, copy);
  try {
    const state = await readGitHub(github, `repos/${repo.full_name}`);
    const excepted = exceptions
      .filter((exception) => (exception.repo ?? repo.name) === repo.name)
      .map(({ rule }) => rule);
    const results = checkRules({ files, github: state }, excepted, ids);
    const paths = ["pebble", "app"].map(
      (name) => `.github/workflows/${name}.yml`,
    );
    const workflows = files.reason ? [] : paths.filter(files.isCommitted);
    return {
      name: repo.full_name,
      isPrivate: repo.private,
      results,
      hasFile: (path) => workflows.includes(path),
      tags: state.tags?.names ?? [],
    };
  } finally {
    clean();
  }
}
