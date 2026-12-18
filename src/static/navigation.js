const desktop = matchMedia("(min-width: 1201px)");
const mobileNav = document.querySelector(".mobile-nav");
const menuToggle = mobileNav.querySelector(".menu-toggle");
const trainingLink = document.querySelector(".mobile-training-link");

if (trainingLink) {
  const setTrainingLink = () => trainingLink.classList.toggle("is-visible", scrollY >= innerHeight);
  addEventListener("pageshow", setTrainingLink);
  addEventListener("resize", setTrainingLink);
  addEventListener("scroll", setTrainingLink, { passive: true });
}

for (const menu of document.querySelectorAll(".desktop-menu .nav-group")) {
  menu.addEventListener("mouseenter", () => { menu.open = true; });
  menu.addEventListener("mouseleave", () => {
    if (!menu.contains(document.activeElement)) menu.open = false;
  });
  menu.addEventListener("focusout", (event) => {
    if (!menu.contains(event.relatedTarget)) menu.open = false;
  });
}

mobileNav.addEventListener("toggle", () => {
  menuToggle.setAttribute("aria-label", menuToggle.dataset[mobileNav.open ? "closeLabel" : "openLabel"]);
  if (!mobileNav.open) {
    for (const group of mobileNav.querySelectorAll("details[open]")) group.open = false;
  }
});
mobileNav.addEventListener("click", (event) => {
  if (event.target.closest("a")) mobileNav.open = false;
});
mobileNav.addEventListener("focusout", (event) => {
  if (event.relatedTarget && !mobileNav.contains(event.relatedTarget)) mobileNav.open = false;
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const menu = event.target.closest(".site-header details[open]") || document.querySelector(".site-header details[open]");
  if (!menu) return;
  menu.open = false;
  menu.querySelector(":scope > summary").focus();
});

desktop.addEventListener("change", () => {
  for (const menu of document.querySelectorAll(".site-header details[open]")) menu.open = false;
});

// Retain the form even when the third-party resize script is unavailable.
const form = document.querySelector("iframe[data-tally-src]");
if (form) {
  if (window.Tally) window.Tally.loadEmbeds();
  else form.src = form.dataset.tallySrc;
}

// Native lazy loading may fetch several distant maps on the same page.
if ("IntersectionObserver" in window) {
  const maps = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      maps.unobserve(target);
      target.src = target.dataset.mapSrc;
    }
  }, { rootMargin: "200px" });
  for (const frame of document.querySelectorAll("iframe[data-map-src]")) maps.observe(frame);
}
