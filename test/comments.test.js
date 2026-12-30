import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkComments } from "../src/comments/rule.js";

const command = fileURLToPath(new URL("../bin/pebble.js", import.meta.url));

function problemsIn(file, source) {
  return checkComments(file, source, (path) => path === "docs/why.md");
}

function brokenLines(file, source) {
  return problemsIn(file, source).map(({ line }) => line);
}

const wording = {
  "a label": ["Sign-in form", true],
  "five words": ["One two-part three four's five", true],
  "six words": ["One two three four five six", false],
  "a small first letter": ["sign-in form", false],
  "a period": ["Sign-in form.", false],
  "a to-do": ["TODO feed the birds", false],
  "a word like a to-do": ["NOTES page", true],
  "an accent": ["Café list", true],
  "a comma": ["Birds, seeds", false],
  "nothing at all": ["", false],
  "a section divider": ["--- Env subzones -----", true],
  "a file": ["See docs/why.md", true],
  "a missing file": ["See docs/gone.md", false],
  "a file in different case": ["See docs/WHY.md", false],
  "an https link": ["See https://example.com/why#here", true],
  "an http link": ["See http://example.com/why", false],
  "a link with more words": ["See https://example.com for why", false],
};

for (const [name, [text, isAllowed]] of Object.entries(wording)) {
  test(`${isAllowed ? "allows" : "rejects"} ${name}`, () => {
    const expected = isAllowed ? [] : [1];
    for (const file of ["a.tf", "a.py", "a.yml"]) {
      assert.deepEqual(brokenLines(file, `# ${text}\n`), expected, file);
    }
  });
}

const sources = {
  "Windows line endings": ["a.yaml", "# Bird jobs\r\na: 1\r\n", []],
  "a byte order mark": ["a.yml", "\uFEFF# Bird jobs\n", []],
  "stacked labels": ["a.py", "# Birds\n# Seeds\n\n# Nests\n", [2]],
  "a comment after code": ["a.py", "x = 1  # Birds\n# Seeds\n", [1]],

  "Terraform slashes": ["a.tf", "// Birds\n// lots of birds\n", [2]],
  "Terraform blocks": ["a.tf", "/* Birds */\na = 1\n/*\nx\n*/\n", [1, 3]],
  "Checkov skips": [
    "a.tf",
    "# Bucket\n#checkov:skip=CKV_1:Because, of birds.\n#checkov:skip=CKV_2:x\n",
    [],
  ],
  "a Checkov skip without a reason": ["a.tf", "#checkov:skip=CKV_1\n", [1]],
  "Terraform strings": [
    "a.tf",
    `a = "x # no" + "https://a.b" + "\\" # no"\nb = "$$\{ # no"\n`,
    [],
  ],
  "Terraform strings inside strings": [
    "a.tf",
    `a = "$\{b["# no"]} # no $\{"}"} // no"\n# yes\n`,
    [2],
  ],
  "Terraform heredocs": [
    "a.tf",
    'a = <<-EOT\n  # no\n  it"s\n  EOT\n# yes\nb = <<EOT\n# no\nEOT\n',
    [5],
  ],

  "Python docstrings": [
    "a.py",
    '"""Birds"""\ndef f():\n    """Feeds the birds."""\nclass A: "all the birds"\n',
    [3, 4],
  ],
  "long Python docstrings": ["a.py", '"""Birds\n\nMore.\n"""\n', [1]],
  "Python strings that aren't docstrings": [
    "a.py",
    'x = """\n# no\n"""\nf("lots of birds")\ny: "lots of birds"\nz = (\n  "lots of birds"\n)\n',
    [],
  ],
  "Python strings with quotes": [
    "a.py",
    "a = '\\' # no'\nb = r'\\' # no'\nc = 'it' \"'# no\"\n",
    [],
  ],
  "Python f-strings": [
    "a.py",
    'a = f"{b["# no"]:#x} {{ # no"\nc = f"{d:{e}#} # no"\n# yes\n',
    [3],
  ],
  "a script's first line": ["a.py", "#!/usr/bin/env python3\n# Birds\n", []],
  "a first line further down": ["a.py", "\n#!/usr/bin/env python3\n", [2]],

  "pinned versions": [
    "a.yml",
    "- uses: a/b@123 # v7.0.1\n- uses: a/c@456 # 2.1\n",
    [],
  ],
  "a version with nothing pinned": ["a.yml", "a: 1 # v7.0.1\n", [1]],
  "zizmor ignores": [
    "a.yml",
    "uses: ./a.yml # zizmor: ignore[self-repository]\n",
    [],
  ],
  "YAML strings": [
    "a.yml",
    "a: \"x # no\"\nb: 'it''s # no'\nc: http://a/#no\nd: x#no\n",
    [],
  ],
  "YAML apostrophes": ["a.yml", "a: don't # yes\nb: 'x' # yes\n", [1, 2]],
  "YAML lists": ["a.yml", 'a: [b, "# no", {c: d}] # yes\n', [1]],
  "YAML text blocks": [
    "a.yml",
    "a:\n  - prompt: |\n      # no\n\n      # no\n    b: >-\n      # no\n    # yes\n",
    [8],
  ],
  "scripts in YAML": [
    "a.yml",
    "- run: |\n    # yes\n    echo \"# no\" '\n    # no' $# # yes\n    # Birds\n",
    [2, 4],
  ],
  "a script's first line in YAML": [
    "a.yml",
    "- run: |\n    #!/usr/bin/env bash\n    #!/not/the/first\n",
    [3],
  ],
  "quotes in YAML scripts": [
    "a.yml",
    `- run: |\n    a="$(grep "b # no" "$(c)")" # yes\n    d=$\{e% # no}\n    f $'g\\'t # no'\n    # yes\n`,
    [2, 5],
  ],
  "quoted heredocs in YAML scripts": [
    "a.yml",
    '- run: |\n    cat <<"END-X"\n    # no\n    END-X\n    cat <<\\EOF\n    # no\n    EOF\n    # yes\n',
    [8],
  ],
  "heredocs in YAML scripts": [
    "a.yml",
    "- run: |\n    cat <<'EOF' > a.md\n    # no\n    don't\n    EOF\n    cat <<< x\n    # yes\n",
    [7],
  ],
};

for (const [name, [file, source, expected]] of Object.entries(sources)) {
  test(`checks ${name}`, () => {
    assert.deepEqual(brokenLines(file, source), expected);
  });
}

test("says how to fix each problem", () => {
  const message = (file, source) => problemsIn(file, source)[0].message;
  assert.match(message("a.py", "x = 1 # Birds\n"), /to its own line/);
  assert.match(message("a.tf", "/* Birds */\n"), /with # instead/);
  assert.match(message("a.py", '"""Birds\n"""\n\n"""\na\n"""'), /to one line/);
  assert.match(message("a.py", "# See a.md\n"), /a\.md isn't in this repo/);
  assert.match(message("a.py", "# birds\n"), /up to five words/);
  assert.match(message("a.py", "# TODO birds\n"), /to an issue/);
});

function makeRepo(t, files) {
  const folder = mkdtempSync(join(tmpdir(), "pebble-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet", folder]);
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), source);
  }
  return folder;
}

function run(folder, variables = {}) {
  const env = { ...process.env, GITHUB_ACTIONS: "", ...variables };
  const options = { cwd: folder, encoding: "utf8", env };
  return spawnSync(process.execPath, [command, "comments"], options);
}

test("passes a repo that follows the rule", (t) => {
  const folder = makeRepo(t, {
    ".gitignore": "ignored/\n",
    "docs/why.md": "# lots of words in a heading here\n",
    "ignored/a.py": "# this one is not checked at all\n",
    "src/a.py": "# See docs/why.md\nx = 1\n\n# See docs\n",
  });
  const { status, stdout } = run(join(folder, "src"));
  assert.equal(status, 0);
  assert.match(stdout, /files checked: 1\n/);
});

test("counts a symlink as a file", (t) => {
  const folder = makeRepo(t, { "a.py": "# See b.md\n" });
  const options = { cwd: folder, input: "a.md", encoding: "utf8" };
  const hash = execFileSync("git", ["hash-object", "-w", "--stdin"], options);
  const entry = `120000,${hash.trim()},b.md`;
  execFileSync("git", ["update-index", "--add", "--cacheinfo", entry], options);
  execFileSync("git", ["checkout-index", "b.md"], options);
  assert.equal(run(folder).status, 0);
});

test("lists the file and line of each problem", (t) => {
  const folder = makeRepo(t, {
    "b/ü.py": "x = 1\n# See ignored.md\n",
    ".gitignore": "ignored.md\n",
    "ignored.md": "",
  });
  const local = run(folder);
  assert.equal(local.status, 1);
  assert.match(local.stdout, /^b\/ü\.py:2: ignored\.md isn't in this repo/);

  const onGitHub = run(folder, { GITHUB_ACTIONS: "true" });
  assert.equal(onGitHub.status, 1);
  assert.match(onGitHub.stdout, /^::error file=b\/ü\.py,line=2::b\/ü\.py:2: /);
});

test("fails outside a repo", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "pebble-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const { status, stderr } = run(folder);
  assert.equal(status, 1);
  assert.match(stderr, /weren't checked/);
});
