import { createInterface } from "node:readline";

export async function choose({ ask, say }, question, choices) {
  for (let tries = 0; tries < 3; tries += 1) {
    const answer = (
      await ask(`${question} [${choices.join("/")}]`)
    ).toLowerCase();
    if (choices.includes(answer)) return answer;
    say(`Type ${choices.join(" or ")}.`);
  }
  throw new Error("Pebble stopped there. Run it again when you're ready.");
}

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
