import { HOME_CAMPAIGNS } from './campaigns.js'
import { addManualEntry, homeSummary, setCampaignField } from './geo.js'
import { getStore, saveStore } from './geo-panel.js'

const eur = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const int = new Intl.NumberFormat('en-US')
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const pct = (p) => `${Math.round(p * 100)}%`
const $ = (id) => document.getElementById(id)

function campaignCard(r) {
  const notes = []
  if (r.needsCollect) notes.push('Total not captured yet: click ⭐ Collect donors on this campaign’s page.')
  if (!r.rateKnown && r.lgEUR === 0 && !r.needsCollect) notes.push('Exchange rate unknown until a bookmark click on any campaign.')
  const recent = r.manual.slice(-4).reverse()
  const entries = recent.length
    ? `<ul class="home-entries">${recent
        .map((m) => `<li><span>${esc(m.date || '')} · ${esc(m.source || 'manual')}</span><b>${eur.format(Number(m.amount) || 0)}</b></li>`)
        .join('')}</ul>`
    : ''
  return `<article class="home-card">
    <header class="home-card__head">
      <h2>${esc(r.name)}</h2>
      <span class="badge">${r.daysLeft} days left · ${esc(r.deadlineLabel)}</span>
    </header>
    <p class="home-card__total"><b>${eur.format(r.total)}</b> of ${eur.format(r.target)}</p>
    <div class="home-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.progress * 100)}"><i style="width:${(r.progress * 100).toFixed(1)}%"></i></div>
    <p class="home-card__pct">${pct(r.progress)} · still needed <b>${eur.format(r.remaining)}</b></p>
    <ul class="home-breakdown">
      <li><span>LaunchGood raised</span><b>${eur.format(r.lgEUR)}</b></li>
      <li><span>Other sources (manual)</span><b>${eur.format(r.manualEUR)}</b></li>
      <li><span>Paid outside LaunchGood</span><b>${eur.format(r.paidEUR)}</b></li>
      <li><span>Supporters on LaunchGood</span><b>${r.supporters != null ? int.format(r.supporters) : '—'}</b></li>
    </ul>
    ${notes.map((n) => `<p class="muted small">${esc(n)}</p>`).join('')}
    ${entries}
  </article>`
}

/** Renders the cumulative total and one column per campaign into `root`. */
export function renderHome(root, now = Date.now()) {
  const s = homeSummary({ store: getStore(), campaigns: HOME_CAMPAIGNS, now })
  root.innerHTML = `
    <section class="home-total">
      <div><span class="muted small">Cumulative total</span><p class="home-total__amount">${eur.format(s.total)}</p></div>
      <div><span class="muted small">Combined target</span><p class="home-total__amount">${eur.format(s.target)}</p></div>
      <div><span class="muted small">Still needed</span><p class="home-total__amount">${eur.format(s.remaining)}</p></div>
      <div class="home-total__bar"><div class="home-bar"><i style="width:${(s.progress * 100).toFixed(1)}%"></i></div><span class="small muted">${pct(s.progress)} of both targets</span></div>
    </section>
    <div class="home-grid">${s.rows.map(campaignCard).join('')}</div>`
}

/** Wires the entry forms. Campaign selects are filled from HOME_CAMPAIGNS. */
export function initHome({ onChange }) {
  const options = HOME_CAMPAIGNS.map((c) => `<option value="${c.id}">${esc(c.short)}</option>`).join('')
  $('home-entry-campaign').innerHTML = options
  $('home-paid-campaign').innerHTML = options
  $('home-entry-date').value = new Date().toISOString().slice(0, 10)

  $('home-entry-form').addEventListener('submit', (e) => {
    e.preventDefault()
    const amount = Number($('home-entry-amount').value)
    if (!(amount > 0)) return
    const id = Number($('home-entry-campaign').value)
    saveStore(addManualEntry(getStore(), id, { amount, date: $('home-entry-date').value, source: $('home-entry-source').value.trim().slice(0, 60) || 'manual' }))
    $('home-entry-amount').value = ''
    $('home-entry-source').value = ''
    onChange()
  })

  $('home-paid-form').addEventListener('submit', (e) => {
    e.preventDefault()
    const amount = Number($('home-paid-amount').value)
    if (!(amount >= 0)) return
    const id = Number($('home-paid-campaign').value)
    saveStore(setCampaignField(getStore(), id, { alreadyPaidEUR: amount }))
    onChange()
  })
}
