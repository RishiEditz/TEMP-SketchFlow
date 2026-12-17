/* Startup splash: if the reveal video cannot load (missing file, codec,
   blocked autoplay with no frame), remove its box so the static logo — which
   CSS keeps as the fallback — shows instead of a black rectangle.
   Loaded as an external file because the CSP forbids inline scripts. */
(function () {
  var v = document.querySelector('.sf-video video');
  if (!v) return;
  var drop = function () {
    var box = v.closest('.sf-video');
    if (box && box.parentNode) box.parentNode.removeChild(box);
  };
  v.addEventListener('error', drop);
  // No frame after 8s (very slow disk / stalled read) → same fallback.
  var timer = setTimeout(function () {
    if (v.readyState < 2) drop();
  }, 8000);
  var ready = function () { clearTimeout(timer); };
  v.addEventListener('loadeddata', ready);
  v.addEventListener('canplay', ready);
})();
