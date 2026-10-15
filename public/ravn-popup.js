(function () {
  var script = document.currentScript
  if (!script) return
  var slug = script.getAttribute('data-ravn-form')
  if (!slug) return
  var origin = new URL(script.src).origin

  var button = document.createElement('button')
  button.textContent = 'Subscribe'
  button.setAttribute('type', 'button')
  button.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483000;padding:12px 20px;border-radius:9999px;border:none;background:#111;color:#fff;font:14px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.2);'

  var overlay = document.createElement('div')
  overlay.style.cssText = 'display:none;position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.5);align-items:center;justify-content:center;'

  var frame = document.createElement('iframe')
  frame.src = origin + '/f/' + encodeURIComponent(slug) + '?embed=1'
  frame.style.cssText = 'width:360px;max-width:92vw;height:420px;max-height:90vh;border:0;border-radius:12px;background:#fff;'

  var close = document.createElement('button')
  close.textContent = '✕'
  close.setAttribute('type', 'button')
  close.setAttribute('aria-label', 'Close')
  close.style.cssText = 'position:absolute;top:calc(50% - 210px - 40px);right:calc(50% - 180px);width:32px;height:32px;border-radius:9999px;border:none;background:#fff;cursor:pointer;font:16px/1 system-ui,sans-serif;'

  overlay.appendChild(frame)
  overlay.appendChild(close)
  document.body.appendChild(button)
  document.body.appendChild(overlay)

  function open() {
    overlay.style.display = 'flex'
  }
  function hide() {
    overlay.style.display = 'none'
  }

  button.addEventListener('click', open)
  close.addEventListener('click', hide)
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) hide()
  })
})()
