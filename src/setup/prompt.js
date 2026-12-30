import { createInterface } from "node:readline";

export function openPrompt(input = process.stdin, output = process.stdout) {
  const reader = createInterface({ input });
  const lines = reader[Symbol.asyncIterator]();
  async function ask(question) {
    output.write(`${question} `);
    const { value = "" } = await lines.next();
    return value.trim();
  }
  return {
    ask,
    say: (text) => output.write(`${text}\n`),
    confirm: async (question) =>
      /^y(?:es)?$/i.test(await ask(`${question} [y/N]`)),
    close: () => reader.close(),
  };
}
