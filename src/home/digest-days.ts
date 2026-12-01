/**
 * Date groups on the home digest follow the rows already filtered in place.
 * A group whose rows are all hidden is hidden with them.
 * The empty state stays with the filter presenter: this only updates groups.
 */
export function syncDigestDays(scope: ParentNode): void {
  for (const day of scope.querySelectorAll<HTMLElement>("[data-day]")) {
    const cards = [...day.querySelectorAll<HTMLElement>("[data-card]")];
    const visible = cards.filter((card) => !card.hidden).length;
    day.hidden = visible === 0;
    const count = day.querySelector<HTMLElement>("[data-day-count]");
    if (count) count.textContent = `${visible} 条`;
  }
}

export function bindDigestDays(root: ParentNode = document): void {
  const scope = root.querySelector<HTMLElement>("[data-filter-root]");
  if (!scope || scope.dataset.digestDaysBound === "true") return;
  scope.dataset.digestDaysBound = "true";
  const sync = () => syncDigestDays(scope);
  for (const button of scope.querySelectorAll<HTMLButtonElement>(
    "button[data-topic], button[data-priority], [data-reset]",
  )) {
    button.addEventListener("click", sync);
  }
  sync();
}
