(() => {
  const { api, $, esc, money, toast } = window.MC;

  const list = $('#pcList');
  const summary = $('#pcSummary');
  const tabs = $('#pcTabs');
  const search = $('#pcSearch');

  let parcels = [];
  let counts = {};
  let filter = 'all';
  let mode = 'out';

  const COLORS = {
    ready: ['#fff4e0', '#a15c00'],
    transit: ['#e8f3ff', '#1459a8'],
    out: ['#eaf6ff', '#0b6aa8'],
    delivered: ['#e6f6ec', '#1f7a4a'],
    problem: ['#fdecea', '#b3261e']
  };

  function when(v) {
    const d = v ? new Date(v) : null;

    return d && !Number.isNaN(d.getTime()) ? d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  }

  function whatsapp(p) {
    const m = String(p.mobile || '').replace(/\D/g, '').slice(-10);
    const text = `Namaste ${String(p.fullName || '').trim().split(/\s+/)[0] || 'Customer'} ji 🙏\nMemora Creations ka aapka order ${p.orderId} ${p.courier || 'courier'} se bheja gaya hai (AWB ${p.awb}).`;

    return m ? `https://wa.me/91${m}?text=${encodeURIComponent(text)}` : '';
  }

  const BACK_TABS = { ready: 'Pickup pending', transit: 'Raaste me', out: 'Pahunchne wala', delivered: 'Aa gaya', problem: 'Dikkat' };
  const OUT_TABS = { ready: 'Pickup pending', transit: 'On the way', out: 'Out for delivery', delivered: 'Delivered', problem: 'Problem' };

  function backCard(p) {
    const [bg, fg] = COLORS[p.kind] || COLORS.ready;
    const track = `https://shiprocket.co/tracking/${encodeURIComponent(p.awb)}`;
    const lines = [
      p.bookedAt ? `Pickup book: ${when(p.bookedAt)}` : '',
      p.pickedUpAt ? `Customer se uthaya: ${when(p.pickedUpAt)}` : '',
      p.arrivedAt ? `Aapke paas aaya: ${when(p.arrivedAt)}` : (p.eta ? `Kab tak aayega: ${when(p.eta).split(',')[0]}` : ''),
      p.trackedAt ? `Status check: ${when(p.trackedAt)}` : ''
    ].filter(Boolean).map(esc).join('<br>');

    return `
      <article class="rp-card">
        <div>
          <span class="rp-badge" style="background:${bg};color:${fg}">${esc(p.kindLabel)}</span>
          <div class="ac-name" style="margin-top:8px">${esc(p.fullName || 'Customer')}</div>
          <div class="ac-meta">${esc(p.mobile)}<br>Order ${esc(p.orderId)} · ${esc(money(p.amount))}
            ${p.paymentMethod === 'COD' ? '<span class="rp-cod">COD</span>' : ''}<br>${esc(p.requestType === 'REPLACEMENT' ? 'Replacement' : 'Return')}: ${esc(p.reason)}</div>
        </div>
        <div class="rp-lines">
          <div><b>${esc(p.courier || 'Courier')}</b>${p.awb ? ' · AWB ' + esc(p.awb) : ''}</div>
          <div>${esc(p.status)}</div>
          ${p.lastLocation ? `<div>📍 Abhi kahan: <b>${esc(p.lastLocation)}</b>${p.lastActivityAt ? ' (' + esc(when(p.lastActivityAt)) + ')' : ''}</div>` : ''}
          <div class="rp-muted">${lines}</div>
          ${p.note ? `<div class="rp-muted">${esc(p.note)}</div>` : ''}
          ${p.requestStatus === 'APPROVED' && p.kind === 'delivered' ? '<div class="rp-muted">✅ Saman aa gaya. Check karke Return Requests me "Mark completed" karein, phir refund.</div>' : ''}
        </div>
        <div class="ac-actions">
          ${p.awb ? `<a class="ac-wa" target="_blank" rel="noopener noreferrer" href="${esc(track)}">Track</a>` : ''}
          <a class="ac-wa" href="/admin/return-requests.html">Return request</a>
        </div>
      </article>`;
  }

  function card(p) {
    if (mode === 'back') return backCard(p);

    const [bg, fg] = COLORS[p.kind] || COLORS.ready;
    const track = p.trackingUrl || `https://shiprocket.co/tracking/${encodeURIComponent(p.awb)}`;
    const wa = whatsapp(p);
    const dates = [
      p.pickedUpAt ? `Uthaya: ${when(p.pickedUpAt)}` : '',
      p.deliveredAt ? `Delivered: ${when(p.deliveredAt)}` : (p.eta ? `Expected: ${when(p.eta).split(',')[0]}` : ''),
      p.lastTrackedAt ? `Status check: ${when(p.lastTrackedAt)}` : ''
    ].filter(Boolean).map(esc).join('<br>');

    return `
      <article class="rp-card">
        <div>
          <span class="rp-badge" style="background:${bg};color:${fg}">${esc(p.kindLabel)}</span>
          <div class="ac-name" style="margin-top:8px">${esc(p.fullName || 'Customer')}</div>
          <div class="ac-meta">${esc(p.mobile)}<br>Order ${esc(p.orderId)} · ${esc(money(p.amount))}
            ${p.paymentMethod === 'COD' ? '<span class="rp-cod">COD</span>' : ''}<br>${esc(p.city)}</div>
        </div>
        <div class="rp-lines">
          <div><b>${esc(p.courier || 'Courier')}</b> · AWB ${esc(p.awb)}</div>
          <div>${esc(p.status || 'Status abhi nahi aaya')}</div>
          <div class="rp-muted">${dates}</div>
        </div>
        <div class="ac-actions">
          <a class="ac-wa" target="_blank" rel="noopener noreferrer" href="${esc(track)}">Track</a>
          ${wa ? `<a class="ac-wa" target="_blank" rel="noopener noreferrer" href="${esc(wa)}">WhatsApp</a>` : ''}
        </div>
      </article>`;
  }

  function render() {
    const q = String(search.value || '').trim().toLowerCase();
    const shown = parcels.filter(p => (filter === 'all' || p.kind === filter) &&
      (!q || [p.orderId, p.fullName, p.mobile, p.awb].some(v => String(v || '').toLowerCase().includes(q))));

    $('#pcMode').querySelectorAll('.rp-tab').forEach(b => b.classList.toggle('active', b.dataset.m === mode));

    tabs.querySelectorAll('.rp-tab').forEach(b => {
      const n = counts[b.dataset.s];
      const names = mode === 'back' ? BACK_TABS : OUT_TABS;
      const base = names[b.dataset.s] || 'All';

      b.textContent = n ? `${base} (${n})` : base;
      b.classList.toggle('active', b.dataset.s === filter);
    });

    summary.textContent = shown.length ? `${shown.length} parcel${shown.length === 1 ? '' : 's'}` : '';
    list.innerHTML = shown.length ? shown.map(card).join('') : '<div class="ac-state">Yahan koi parcel nahi hai.</div>';
  }

  async function load() {
    list.innerHTML = '<div class="ac-state">Loading...</div>';

    try {
      const data = await api(mode === 'back' ? '/admin/return-pickups' : '/admin/parcels');

      parcels = data.parcels || [];
      counts = data.counts || {};
      render();
    } catch (e) {
      list.innerHTML = '<div class="ac-state">Parcels load nahi hue. Server so raha ho to ek minute baad Refresh dabayein.</div>';
      toast(e.message || 'Could not load parcels.', 'error');
    }
  }

  tabs.addEventListener('click', e => {
    const b = e.target.closest('[data-s]');

    if (!b) return;
    filter = b.dataset.s;
    render();
  });

  $('#pcMode').addEventListener('click', e => {
    const b = e.target.closest('[data-m]');

    if (!b || b.dataset.m === mode) return;
    mode = b.dataset.m;
    filter = 'all';
    parcels = [];
    counts = {};
    load();
  });

  search.addEventListener('input', render);

  $('#pcRefresh').addEventListener('click', async e => {
    const btn = e.currentTarget;

    btn.disabled = true;
    btn.textContent = 'Shiprocket se pooch rahe hain...';

    try {
      const r = await api(mode === 'back' ? '/admin/return-pickups/refresh' : '/admin/parcels/refresh', { method: 'POST', body: JSON.stringify({}) });

      toast(`${r.checked} parcel check hue, ${r.updated} order aage badhe.`, 'success');
      await load();
    } catch (err) {
      toast(err.message || 'Refresh nahi hua.', 'error');
    }

    btn.disabled = false;
    btn.textContent = 'Refresh status';
  });

  load();
})();
