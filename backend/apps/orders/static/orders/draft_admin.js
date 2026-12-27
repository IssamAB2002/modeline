// Draft order page: show only the chosen wilaya's baladias/hubs, and the chosen
// product's sizes/colours. Options carry data-parent (see ParentSelect).
(function () {
  "use strict";
  const allOptions = new WeakMap();

  function parentSelect(select) {
    const kind = select.dataset.childOf;
    if (kind === "wilaya") return document.getElementById("id_wilaya");
    const row = select.closest("tr");
    return row && row.querySelector('select[name$="-product"]');
  }

  function filter(select) {
    const parent = parentSelect(select);
    if (!parent) return;
    if (!allOptions.has(select)) allOptions.set(select, Array.from(select.options));
    const current = select.value;
    const options = allOptions.get(select).filter((o) => !o.value || o.dataset.parent === parent.value);
    select.replaceChildren(...options);
    select.value = options.some((o) => o.value === current) ? current : "";
  }

  const filterAll = (root) => root.querySelectorAll("select[data-child-of]").forEach(filter);

  document.addEventListener("DOMContentLoaded", () => {
    filterAll(document);
    document.addEventListener("change", (event) => {
      const target = event.target;
      if (target.id === "id_wilaya" || /-product$/.test(target.name || "")) filterAll(document);
    });
    document.addEventListener("formset:added", (event) => filterAll(event.target));
    // A double-click on "convert" must not create two orders. Disabled after the
    // submit has started, so the button's name is still sent.
    document.addEventListener("submit", () => setTimeout(() => {
      document.querySelectorAll('input[name="_convert"]').forEach((b) => { b.disabled = true; });
    }));
  });
})();
