// Lets the title of the clicked post glide between the home page and the post.
// Runs before the first paint, so that the browser sees the name in time.
(() => {
  function mark(url, finished) {
    if (!url) return;
    const path = new URL(url).pathname;
    const title = [...document.querySelectorAll(".post-list h2 > a")]
      .find((a) => a.pathname === path);
    if (!title) return;
    title.style.viewTransitionName = "post-title";
    finished.finally(() => title.style.viewTransitionName = "");
  }
  addEventListener("pageswap", (event) => {
    if (!event.viewTransition) return;
    mark(event.activation?.entry?.url, event.viewTransition.finished);
  });
  addEventListener("pagereveal", (event) => {
    if (!event.viewTransition) return;
    mark(
      globalThis.navigation?.activation?.from?.url,
      event.viewTransition.finished,
    );
  });
})();
