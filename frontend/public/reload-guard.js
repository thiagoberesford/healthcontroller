/* O GitHub Pages serve este HTML com cache (max-age=600) e os assets com
   hash antigo dão 404 após cada deploy. Se o bundle falhar a carregar
   (HTML em cache a referenciar hash inexistente), faz um reload único —
   o pedido novo traz o HTML atual. */
(function () {
  var reloaded = false;
  try { reloaded = sessionStorage.getItem("hc-reloaded") === "1"; } catch (e) {}
  window.addEventListener(
    "error",
    function (e) {
      if (reloaded) return;
      if (e && e.target && e.target.tagName === "SCRIPT") {
        try { sessionStorage.setItem("hc-reloaded", "1"); } catch (err) {}
        location.reload();
      }
    },
    true,
  );
})();
