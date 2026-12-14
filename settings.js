'use strict';
const $ = id => document.getElementById(id);

const scaleEl = $('scale'), gainEl = $('gain');
const scaleVal = $('scaleVal'), gainVal = $('gainVal');
const enabledEl = $('enabled'), clickwaveEl = $('clickwave'), autostartEl = $('autostart');

// 滑块已填充部分的渐变位置
function paint(el) {
  const min = +el.min, max = +el.max;
  el.style.setProperty('--p', ((el.value - min) / (max - min) * 100) + '%');
}

function markPresets() {
  const v = +scaleEl.value;
  for (const chip of $('scalePresets').children) {
    chip.classList.toggle('on', +chip.dataset.v === v);
  }
}

function syncLabels() {
  scaleVal.textContent = scaleEl.value + '%';
  gainVal.textContent = gainEl.value + '%';
  paint(scaleEl); paint(gainEl);
  markPresets();
}

function apply(patch) {
  window.settings.patch(patch);
}

scaleEl.oninput = () => {
  syncLabels();
  apply({scale: +scaleEl.value / 100});
};
gainEl.oninput = () => {
  syncLabels();
  apply({gain: +gainEl.value / 100});
};
enabledEl.onchange = () => apply({enabled: enabledEl.checked});
clickwaveEl.onchange = () => apply({clickwave: clickwaveEl.checked});
autostartEl.onchange = () => apply({autostart: autostartEl.checked});

$('scalePresets').onclick = e => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  scaleEl.value = chip.dataset.v;
  syncLabels();
  apply({scale: +chip.dataset.v / 100});
};

$('reset').onclick = () => window.settings.reset();

window.settings.get().then(cfg => {
  scaleEl.value = Math.round(cfg.scale * 100);
  gainEl.value = Math.round(cfg.gain * 100);
  enabledEl.checked = cfg.enabled;
  clickwaveEl.checked = cfg.clickwave;
  autostartEl.checked = cfg.autostart;
  syncLabels();
});
