// lib/research.mjs — collection: turn a lead into a verified dossier.
// Adapters: "osm" (Nominatim/Overpass, no key, works from any IP),
//           "maps" (facts captured from the business's Google listing), "csv" (given facts).
const UA = 'leadwise-automation/1.0 (+https://github.com/abdulazizaboetaky)';

export function slugify(s) {
  return String(s).trim().toLowerCase()
    .replace(/[\s\u00a0]+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .replace(/-+/g, '-').replace(/^-|-$/g, '');
}

export async function checkSite(url) {
  if (!url) return { status: 'none', alive: false, url: '' };
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': UA } });
    clearTimeout(t);
    const html = await r.text().catch(() => '');
    const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
    const parked = /(domain (is )?for sale|parked|expired|coming soon|under construction|default web page)/i.test(title + ' ' + html.slice(0, 2000));
    return { status: r.ok && !parked ? 'alive' : (parked ? 'dead' : 'error'), http: r.status, url: r.url || url, title: title.trim().slice(0, 120) };
  } catch (e) {
    return { status: 'dead', alive: false, url, error: String(e.message || e).slice(0, 80) };
  }
}

async function nominatim(name, city) {
  const q = [name, city, 'Egypt'].filter(Boolean).join(' ');
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&addressdetails=1&limit=3&q=${encodeURIComponent(q)}`;
  const r = await fetch(u, { headers: { 'user-agent': UA } });
  if (!r.ok) return null;
  const arr = await r.json();
  const hit = arr.find(x => (x.name || '').toLowerCase().includes(String(name).toLowerCase().slice(0, 6))) || arr[0];
  if (!hit) return null;
  const e = hit.extratags || {};
  return {
    name: hit.name || name,
    address: (hit.display_name || '').split(',').slice(0, 3).join(', '),
    phone: e.phone || e['contact:phone'] || '',
    website: e.website || e['contact:website'] || '',
    hours: e.opening_hours || '',
    coords: [parseFloat(hit.lat), parseFloat(hit.lon)],
    maps_url: `https://www.google.com/maps/search/?api=1&query=${parseFloat(hit.lat)},${parseFloat(hit.lon)}`,
    source: 'osm:nominatim',
  };
}

export async function enrich(lead) {
  const d = {
    slug: lead.slug || slugify(`${lead.name}-${lead.city || ''}`),
    name: lead.name,
    category: lead.category || 'generic',
    city: lead.city || '',
    address: lead.address || '',
    phone: lead.phone || '',
    whatsapp: lead.whatsapp || '',
    hours: lead.hours || '',
    hours_table: lead.hours_table || null,
    coords: lead.coords || null,
    maps_url: lead.maps_url || '',
    website: lead.website || '',
    sources: [],
    facts_verified_at: new Date().toISOString(),
  };
  if (lead.source === 'osm' && (!d.phone || !d.address)) {
    const n = await nominatim(lead.name, lead.city);
    if (n) {
      for (const k of ['address', 'phone', 'hours', 'coords', 'maps_url']) if (!d[k] && n[k]) d[k] = n[k];
      if (!d.website) d.website = n.website;
      d.sources.push({ type: n.source, url: `https://www.openstreetmap.org/search?query=${encodeURIComponent(lead.name)}`, at: d.facts_verified_at });
    }
  }
  if (lead.source === 'maps') {
    d.sources.push({ type: 'google_maps_listing', url: lead.maps_url || '', at: d.facts_verified_at, note: 'name, phone, hours, address read from the business listing' });
  }
  const site = await checkSite(d.website);
  d.site_status = site.status; d.site_url = site.url; d.site_http = site.http || null; d.site_title = site.title || '';
  if (site.status === 'none') d.gap = 'no_site';
  else if (site.status === 'dead') d.gap = 'dead_site';
  else if (!d.hours) d.gap = 'no_hours';
  else d.gap = 'has_site';
  return d;
}
