const find = (id) => document.getElementById(id);

const copy = find("copy");
copy.hidden = !navigator.clipboard;
copy.addEventListener("click", async () => {
  find("copied").textContent = "";
  try {
    await navigator.clipboard.writeText(find("command").textContent);
    find("copied").textContent = "Copied. Paste it into your terminal.";
  } catch {
    find("copied").textContent =
      "Your browser didn't allow the copy. Select the command and copy it instead.";
  }
});
