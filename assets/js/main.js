/** StructCalc: shared site scripts (all pages). Each block exits quietly if its elements are absent. */

/* ---- Mobile navigation: toggle the menu and keep aria-expanded in sync ---- */
const menuBtn = document.querySelector('.menu-btn');
const menu = document.getElementById('menu');
if (menuBtn) {
  menuBtn.addEventListener('click', () => {
    menuBtn.setAttribute('aria-expanded', menu.classList.toggle('open'));
  });
  menu.addEventListener('click', e => { if (e.target.tagName === 'A') menu.classList.remove('open'); });
}

/* ---- Sample sheet modal (index.html): uses the native <dialog> element ---- */
const modal = document.getElementById('modal');
if (modal) {
  document.querySelectorAll('.thumb').forEach(t => t.addEventListener('click', () => {
    document.getElementById('modal-img').src = t.dataset.img;
    document.getElementById('modal-title').textContent = t.dataset.title;
    modal.showModal();
  }));
  document.getElementById('modal-close').addEventListener('click', () => modal.close());
  modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });   // click backdrop to close
}

/* ---- Formula hub (formulas.html): category filter + text search work together ---- */
const filterBtns = document.querySelectorAll('.filters button[data-filter]');
const searchBox = document.getElementById('search');
if (filterBtns.length) {
  let category = 'all';

  // Show a card only if it matches both the active category and the search text.
  const applyFilters = () => {
    const term = searchBox ? searchBox.value.trim().toLowerCase() : '';
    let shown = 0;
    document.querySelectorAll('.formula').forEach(card => {
      const match = (category === 'all' || card.dataset.cat === category) && card.textContent.toLowerCase().includes(term);
      card.hidden = !match;
      if (match) shown++;
    });
    const noResults = document.getElementById('no-results');
    if (noResults) noResults.hidden = shown > 0;
  };

  filterBtns.forEach(btn => btn.addEventListener('click', () => {
    category = btn.dataset.filter;
    filterBtns.forEach(b => b.setAttribute('aria-pressed', b === btn));
    applyFilters();
  }));
  if (searchBox) searchBox.addEventListener('input', applyFilters);
}

/* ---- Demo inquiry form (index.html): front-end only, nothing is sent ---- */
const form = document.getElementById('inquiry-form');
if (form) {
  form.addEventListener('submit', e => {
    e.preventDefault();
    document.getElementById('form-status').innerHTML = '<span class="ok">Inquiry received (demo only, nothing was sent).</span>';
    form.reset();
  });
}
