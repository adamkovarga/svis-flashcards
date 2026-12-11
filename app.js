"use strict";

/* global flashcards */

const storageKey = "zadane-otazky-accepted-v1";
const reviewDelay = 3;
const ids = [
  "restart", "load-status", "session", "progress", "progress-value", "mastered-count",
  "review-count", "card", "topic", "review-label", "question", "instruction",
  "choices", "raw-options", "feedback", "feedback-title", "answer", "reveal",
  "check", "miss", "knew", "next", "complete", "complete-title", "complete-summary",
  "reshuffle",
];
const ui = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
const percent = new Intl.NumberFormat("sk", { style: "percent", maximumFractionDigits: 1 });
let deck;
let session;

function shuffled(ids) {
  const queue = [...ids];
  for (let index = queue.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [queue[index], queue[other]] = [queue[other], queue[index]];
  }
  return queue;
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved || saved.total !== deck.size) return null;
    if (saved.fresh.some(id => !deck.has(id))) return null;
    if (saved.reviews.some(review => !deck.has(review.id))) return null;
    if (saved.current && !deck.has(saved.current.id)) return null;
    return saved;
  } catch {
    return null;
  }
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(session));
  } catch {
    // Studying remains available when the browser blocks storage.
  }
}

function restart(focus = true) {
  const previous = session?.current?.id;
  const fresh = shuffled(deck.keys());
  const last = fresh.length - 1;
  if (last > 0 && fresh[last] === previous) {
    [fresh[last], fresh[last - 1]] = [fresh[last - 1], fresh[last]];
  }
  session = { total: deck.size, fresh, reviews: [], mastered: 0, attempts: 0, current: null };
  advance(focus);
}

function advance(focus = true) {
  const due = session.reviews[0];
  // Give unseen cards a turn between reviews, even if several reviews are overdue.
  const canReview = due && (session.fresh.length === 0 ||
    (due.after <= session.attempts && !session.current?.review));
  if (canReview) {
    session.current = { id: session.reviews.shift().id, review: true };
  } else if (session.fresh.length > 0) {
    session.current = { id: session.fresh.pop(), review: false };
  } else {
    session.current = null;
  }

  session.selection = [];
  session.revealed = false;
  session.result = null;
  save();
  render();
  if (focus) {
    (session.current ? ui.question : ui["complete-title"]).focus();
  }
}

function record(correct) {
  session.attempts++;
  session.result = correct ? "correct" : "incorrect";
  if (correct) {
    session.mastered++;
  } else {
    session.reviews.push({ id: session.current.id, after: session.attempts + reviewDelay });
  }
}

function updateSelection() {
  for (const choice of ui.choices.children) {
    choice.setAttribute("aria-pressed", session.selection.includes(choice.dataset.label));
  }
  ui.check.disabled = session.selection.length === 0;
}

function select(choice, multiple) {
  if (session.revealed) return;
  if (session.selection.includes(choice)) {
    session.selection = session.selection.filter(label => label !== choice);
  } else {
    session.selection = multiple ? [...session.selection, choice] : [choice];
  }
  updateSelection();
  save();
}

function renderChoices(card) {
  const multiple = card.correct.length > 1;
  ui.instruction.textContent = multiple ? "Vyber všetky správne možnosti." : "Vyber jednu možnosť.";
  ui.choices.replaceChildren(...card.choices.map(({ label, text }) => {
    const button = document.createElement("button");
    const badge = document.createElement("span");
    const description = document.createElement("span");
    button.type = "button";
    button.className = "choice";
    button.dataset.label = label;
    button.disabled = session.revealed;
    badge.className = "choice-letter";
    badge.textContent = label;
    description.textContent = text;
    button.append(badge, description);
    button.addEventListener("click", () => select(label, multiple));
    if (session.revealed && card.correct.includes(label)) {
      button.dataset.result = "correct";
    } else if (session.revealed && session.selection.includes(label)) {
      button.dataset.result = "incorrect";
    }
    return button;
  }));
  updateSelection();
}

function render() {
  ui.progress.max = deck.size;
  ui.progress.value = session.mastered;
  ui["progress-value"].textContent = percent.format(session.mastered / deck.size);
  ui["mastered-count"].textContent = `Zvládnuté: ${session.mastered} / ${deck.size}`;
  const pending = session.reviews.length + Number(Boolean(session.current?.review && !session.result));
  ui["review-count"].textContent = `Na opakovanie: ${pending}`;

  const card = deck.get(session.current?.id);
  ui.card.hidden = !card;
  ui.complete.hidden = Boolean(card);
  if (!card) {
    ui["complete-summary"].textContent = `Počet opakovaní: ${session.attempts - deck.size}`;
    return;
  }

  ui.question.textContent = card.question;
  ui.topic.textContent = card.topic;
  ui["review-label"].hidden = !session.current.review;
  ui.instruction.hidden = ui.choices.hidden = !card.choices;
  ui["raw-options"].hidden = !card.options;
  ui["raw-options"].textContent = card.options || "";
  if (card.choices) renderChoices(card);
  else ui.choices.replaceChildren();

  ui.feedback.hidden = !session.revealed;
  if (session.revealed) {
    ui.feedback.dataset.result = session.result || "";
    const answerLabels = card.correct || [];
    ui["feedback-title"].textContent = {
      correct: "Správne",
      incorrect: "Otázka sa vráti na zopakovanie",
    }[session.result] || (answerLabels.length > 1 ? "Správne odpovede" : "Správna odpoveď");
    ui.answer.textContent = answerLabels.length
      ? card.choices.filter(choice => answerLabels.includes(choice.label))
        .map(choice => `${choice.label}) ${choice.text}`).join("\n")
      : card.answer;
  }

  ui.reveal.hidden = session.revealed;
  ui.reveal.className = `button ${card.choices ? "button-text" : "button-primary"}`;
  ui.check.hidden = session.revealed || !card.choices;
  ui.miss.hidden = ui.knew.hidden = !session.revealed || Boolean(session.result);
  ui.next.hidden = !session.result;
  const finished = session.mastered === deck.size;
  ui.next.firstChild.textContent = finished ? "Zobraziť výsledok " : "Ďalšia otázka ";
}

ui.reveal.addEventListener("click", () => {
  session.revealed = true;
  save();
  render();
  ui.knew.focus();
});

ui.check.addEventListener("click", () => {
  if (session.revealed || session.selection.length === 0) return;
  const correct = deck.get(session.current.id).correct;
  session.revealed = true;
  record(session.selection.length === correct.length && correct.every(label => session.selection.includes(label)));
  save();
  render();
  ui.next.focus();
});

ui.knew.addEventListener("click", () => {
  record(true);
  advance();
});

ui.miss.addEventListener("click", () => {
  record(false);
  advance();
});

ui.next.addEventListener("click", () => advance());
ui.restart.addEventListener("click", () => restart());
ui.reshuffle.addEventListener("click", () => restart());

function load() {
  try {
    deck = new Map(flashcards.map(card => [card.id, card]));
    if (!deck.size) throw new Error("The deck is empty");
    session = restore();
    if (session) render();
    else restart(false);
    ui["load-status"].hidden = true;
    ui.session.hidden = ui.restart.hidden = false;
  } catch (error) {
    console.error(error);
    ui["load-status"].textContent = "Otázky sa nepodarilo načítať. Skús obnoviť stránku.";
  }
}

load();
