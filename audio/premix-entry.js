// Decide before first paint/legacy boot. Explicit practice, audition and HAZAMA
// links keep their existing engine; ordinary Tabasco listening streams the mix.
(function () {
  const p = new URLSearchParams(location.search);
  const band = p.get("band") || p.get("bandId") || "tabasco";
  const mode = p.get("mode");
  // Older links to the collection of experiments used mode=retakes.
  const ideas = mode === "ideas" || mode === "retakes";
  const original = band === "tabasco" && !p.has("safe") && !p.has("mix") &&
    (ideas || mode === "remake" || mode === "karaoke" || mode === "original" || (!mode && !location.hash));
  if (original && mode === "karaoke") document.documentElement.dataset.brAlbum = "karaoke";
  if (original && ideas) document.documentElement.dataset.brAlbum = "ideas";
  if (original && mode === "remake") document.documentElement.dataset.brAlbum = "ai";
  const stage = band === "tabasco" && mode === "stage" && !p.has("safe") && !p.has("mix");
  document.documentElement.dataset.brSurface = stage ? "stage" : original ? "original" : "practice";
})();
