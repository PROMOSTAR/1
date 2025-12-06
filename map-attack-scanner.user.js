// ==UserScript==
// @name         Karten-Angriffs-Scanner (Taste O)
// @namespace    https://example.com
// @version      0.2
// @description  Aktiviert per Taste "O" ein Overlay auf der Kartenansicht und filtert eingehende Angriffe nach Größe
// @match        https://*.die-staemme.de/game.php*screen=map*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const thresholds = { klein: 1, mittel: 3, gross: 6 };
  const filterLabels = { gross: 'Große Angriffe', mittel: 'Mittlere Angriffe', klein: 'Kleine Angriffe' };
  const activeFilters = new Set(['gross', 'mittel', 'klein']);

  let filterWindow = null;
  let overlay = null;
  let observer = null;
  let overlayVisible = false;

  document.addEventListener('keydown', (ev) => {
    if (ev.key.toLowerCase() === 'o' && !isTyping(ev.target)) {
      ev.preventDefault();
      openFilterWindow();
    }
  });

  window.addEventListener('message', (event) => {
    if (!filterWindow || event.source !== filterWindow) return;
    const data = event.data || {};
    if (data.type === 'applyFilters') {
      overlayVisible = true;
      activeFilters.clear();
      if (data.gross) activeFilters.add('gross');
      if (data.mittel) activeFilters.add('mittel');
      if (data.klein) activeFilters.add('klein');
      updateOverlay();
      attachObserver();
    }
    if (data.type === 'hideOverlay') {
      overlayVisible = false;
      detachObserver();
      if (overlay) overlay.remove();
      overlay = null;
    }
  });

  function isTyping(element) {
    const tag = element.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || element.isContentEditable;
  }

  function openFilterWindow() {
    if (filterWindow && !filterWindow.closed) {
      filterWindow.focus();
      return;
    }

    filterWindow = window.open('', 'dsAttackFilter', 'width=420,height=320');
    if (!filterWindow) return;

    filterWindow.document.write(`
      <html>
        <head>
          <title>Angriffe filtern</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 12px; background: #f7f7f7; }
            h2 { margin-top: 0; }
            .group { margin: 12px 0; }
            label { display: flex; gap: 8px; align-items: center; margin: 6px 0; }
            button { padding: 6px 10px; margin-right: 8px; }
          </style>
        </head>
        <body>
          <h2>Angriffe filtern</h2>
          <p>Wähle, welche Angriffskategorien auf der Karte markiert werden sollen.</p>
          <div class="group">
            <label><input type="checkbox" id="filterGross" checked> Große Angriffe (≥ ${thresholds.gross})</label>
            <label><input type="checkbox" id="filterMittel" checked> Mittlere Angriffe (≥ ${thresholds.mittel})</label>
            <label><input type="checkbox" id="filterKlein" checked> Kleine Angriffe (≥ ${thresholds.klein})</label>
          </div>
          <div class="group">
            <button id="applyBtn">Anwenden</button>
            <button id="hideBtn">Overlay ausblenden</button>
          </div>
          <p style="font-size: 12px; color: #555;">Fenster geöffnet mit Taste "O".</p>
          <script>
            const sendFilters = () => {
              window.opener && window.opener.postMessage({
                type: 'applyFilters',
                gross: document.getElementById('filterGross').checked,
                mittel: document.getElementById('filterMittel').checked,
                klein: document.getElementById('filterKlein').checked,
              }, '*');
            };
            document.getElementById('applyBtn').addEventListener('click', sendFilters);
            document.getElementById('hideBtn').addEventListener('click', () => {
              window.opener && window.opener.postMessage({ type: 'hideOverlay' }, '*');
            });
          <\/script>
        </body>
      </html>
    `);
    filterWindow.document.close();
  }

  function parseMapForAttacks() {
    const icons = document.querySelectorAll('img[src*="/graphic/command/attack"]');
    const results = [];
    const seen = new Set();

    icons.forEach((img) => {
      const cat = categorizeByIcon(img.getAttribute('src'));
      if (!cat) return;

      const villageName = findVillageName(img);
      const key = `${villageName}|${cat}`;
      if (seen.has(key)) return;
      seen.add(key);
      results.push({ name: villageName, category: cat });
    });

    return results;
  }

  function categorizeByIcon(src = '') {
    const url = src.toLowerCase();
    if (url.includes('attack_large')) return 'gross';
    if (url.includes('attack_medium')) return 'mittel';
    if (url.includes('attack_small') || url.includes('attack.png')) return 'klein';
    return null;
  }

  function findVillageName(node) {
    let el = node;
    while (el && el !== document.body) {
      const title = el.getAttribute?.('data-village-name') || el.getAttribute?.('data-title') || el.title;
      if (title) return title;

      const href = el.getAttribute?.('href');
      if (href && href.includes('info_village')) {
        const text = (el.textContent || '').trim();
        if (text) return text;
        const idMatch = href.match(/id=(\d+)/);
        if (idMatch) return `Dorf ${idMatch[1]}`;
      }

      el = el.parentElement;
    }
    return 'Unbekannt';
  }

  function createOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'ds-attack-overlay';
    Object.assign(overlay.style, {
      position: 'fixed',
      top: '70px',
      right: '12px',
      zIndex: 99999,
      background: 'rgba(0,0,0,0.85)',
      color: '#fff',
      padding: '10px',
      minWidth: '240px',
      maxHeight: '420px',
      overflow: 'auto',
      fontSize: '12px',
      borderRadius: '6px',
      boxShadow: '0 0 12px rgba(0,0,0,0.4)',
    });
    document.body.appendChild(overlay);
    return overlay;
  }

  function updateOverlay() {
    if (!overlayVisible) return;
    const data = parseMapForAttacks();
    const grouped = { gross: [], mittel: [], klein: [] };

    data.forEach((v) => {
      if (grouped[v.category]) grouped[v.category].push(v);
    });

    const box = createOverlay();
    const lines = [`<div style="font-weight:bold;margin-bottom:6px;">Angriffsübersicht (Taste O)</div>`];
    lines.push(`<div>Aktive Filter: ${Array.from(activeFilters).map((k) => filterLabels[k]).join(', ') || 'Keine'}</div>`);
    lines.push('<hr style="border:1px solid #444;">');

    ['gross', 'mittel', 'klein'].forEach((key) => {
      if (!activeFilters.has(key)) return;
      const list = grouped[key];
      lines.push(`<div style="margin-top:6px;font-weight:bold;">${filterLabels[key]} (${list.length})</div>`);
      if (!list.length) {
        lines.push('<div style="color:#bbb;">Keine Treffer</div>');
      } else {
        list.forEach((v) => {
          lines.push(`<div>${escapeHtml(v.name)}</div>`);
        });
      }
    });

    box.innerHTML = lines.join('');
  }

  function attachObserver() {
    if (observer) return;
    observer = new MutationObserver(() => {
      clearTimeout(window.__dsUpdateTimer);
      window.__dsUpdateTimer = setTimeout(updateOverlay, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function detachObserver() {
    if (!observer) return;
    observer.disconnect();
    observer = null;
  }

  function escapeHtml(str) {
    return (str || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));
  }
})();
