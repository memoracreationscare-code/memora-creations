(() => {
  const { api, $, esc, toast } = window.MC;

  const msClass = ms => (ms > 1500 ? 'color:#b3261e' : ms > 600 ? 'color:#b26a00' : 'color:#1f9d55');
  const ms = n => `<b style="${msClass(n)}">${Number(n) || 0} ms</b>`;

  function render(d) {
    const o = d.overall || {};
    const rows = (d.routes || []).map(r => `
      <tr>
        <td><code>${esc(r.route)}</code></td>
        <td>${r.count}</td><td>${ms(r.avg)}</td><td>${ms(r.p95)}</td>
        <td>${r.errors ? `<b style="color:#b3261e">${r.errors}</b>` : '0'}</td>
      </tr>`).join('');

    $('#pfBody').innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:18px">
        ${[
          ['Requests', o.count || 0],
          ['Average', ms(o.avg)],
          ['p95 (slow end)', ms(o.p95)],
          [`Slow (>${d.slowMs} ms)`, d.slow || 0],
          ['Server errors', d.errors || 0]
        ].map(([k, v]) => `<div style="background:#fff;border:1px solid #e9dfd4;border-radius:14px;padding:14px">
          <div style="font-size:12px;color:#81776f">${k}</div><div style="font-size:22px;margin-top:4px">${v}</div></div>`).join('')}
      </div>
      <div style="background:#fff;border:1px solid #e9dfd4;border-radius:14px;padding:14px;overflow:auto">
        <h3 style="margin:0 0 10px">Sabse slow pages / APIs</h3>
        ${rows ? `<table style="width:100%;border-collapse:collapse;font-size:14px">
          <thead><tr style="text-align:left;color:#81776f"><th>API</th><th>Calls</th><th>Avg</th><th>p95</th><th>Errors</th></tr></thead>
          <tbody>${rows}</tbody></table>` : '<div class="ac-state">Abhi koi data nahi. Thodi der website use hone do.</div>'}
      </div>
      <p style="color:#81776f;font-size:13px">Shuru hua: ${esc(new Date(d.since).toLocaleString())}.
        Pehli request Render ke "sleep" se uthne par 30-50 sec le sakti hai, wo yaha slow dikhegi.</p>`;
  }

  async function load() {
    try {
      render(await api('/admin/performance'));
    } catch (e) {
      $('#pfBody').innerHTML = '<div class="ac-state">Load nahi hua. Owner login se dekho.</div>';
      if (toast) toast(e.message || 'Error');
    }
  }

  $('#pfRefresh')?.addEventListener('click', load);
  load();
})();
