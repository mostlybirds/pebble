import { missing, notOffered, ok } from "./status.js";

// GitHub uses the first one
export const ownersFiles = [
  ".github/CODEOWNERS",
  "CODEOWNERS",
  "docs/CODEOWNERS",
];

export function checkOwners({ files, github }) {
  if (github.protection?.isOffered === false) return notOffered("code owners");
  const path = ownersFiles.find((place) => files.isCommitted(place));
  if (!path) return missing();
  return /^\s*\*\s+[^\s#]*@/m.test(files.read(path))
    ? ok()
    : missing(`${path} doesn't have a line that covers every file.`);
}
