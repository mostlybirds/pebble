const find = (id) => document.getElementById(id);

const steps = [...find("steps").children];
const bubbles = document.querySelectorAll("[data-step]");
let current = 1;

function show(step) {
  current = step;
  for (const [index, item] of steps.entries()) {
    if (index + 1 === step) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  }
  for (const bubble of bubbles) {
    bubble.classList.toggle("off", Number(bubble.dataset.step) > step);
  }
  find("back").setAttribute("aria-disabled", String(step === 1));
  find("next").textContent = step === steps.length ? "Replay" : "Next";
}

function go(step) {
  show(step);
  find("now").textContent =
    `Step ${step} of ${steps.length}. ${steps[step - 1].textContent}`;
}

find("back").addEventListener("click", () => {
  if (current > 1) go(current - 1);
});
find("next").addEventListener("click", () => {
  go(current === steps.length ? 1 : current + 1);
});
find("controls").hidden = false;
show(1);
