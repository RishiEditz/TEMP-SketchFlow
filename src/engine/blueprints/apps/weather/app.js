
// ---------------- Weather (Open-Meteo, no API key) ----------------
const CODES = {
  0: ['☀️', 'Clear sky'], 1: ['🌤️', 'Mainly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Cloudy'], 45: ['🌫️', 'Fog'], 48: ['🌫️', 'Freezing fog'],
  51: ['🌦️', 'Light drizzle'], 53: ['🌦️', 'Drizzle'], 55: ['🌧️', 'Heavy drizzle'], 61: ['🌦️', 'Light rain'], 63: ['🌧️', 'Rain'], 65: ['🌧️', 'Heavy rain'],
  66: ['🌧️', 'Freezing rain'], 67: ['🌧️', 'Freezing rain'], 71: ['🌨️', 'Light snow'], 73: ['🌨️', 'Snow'], 75: ['❄️', 'Heavy snow'], 77: ['🌨️', 'Snow grains'],
  80: ['🌦️', 'Rain showers'], 81: ['🌧️', 'Rain showers'], 82: ['⛈️', 'Violent showers'], 85: ['🌨️', 'Snow showers'], 86: ['❄️', 'Snow showers'],
  95: ['⛈️', 'Thunderstorm'], 96: ['⛈️', 'Thunderstorm with hail'], 99: ['⛈️', 'Thunderstorm with hail'],
};
const code = (c, day = 1) => { const v = CODES[c] || ['🌡️', 'Unknown']; return [c <= 1 && !day ? '🌙' : v[0], v[1]]; };
let unit = store.get('unit', CONFIG.units);
let place = store.get('place', null);
let recent = store.get('recent', []);
let last = null;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('The weather service answered ' + r.status + '.');
  return r.json();
}
async function findCity(name) {
  const d = await getJson('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(name));
  const c = d.results && d.results[0];
  if (!c) throw new Error('No place called “' + name + '” was found. Check the spelling.');
  return { name: c.name, region: [c.admin1, c.country].filter(Boolean).join(', '), lat: c.latitude, lon: c.longitude };
}
async function load(p) {
  place = p; store.set('place', p);
  $('#now').innerHTML = '<p class="muted center">Loading weather for ' + esc(p.name) + '…</p>';
  try {
    const u = unit === 'f' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '';
    last = await getJson('https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lon
      + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,precipitation'
      + '&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,uv_index_max'
      + '&timezone=auto&forecast_days=7' + u);
    recent = [p, ...recent.filter((r) => r.name !== p.name)].slice(0, 5);
    store.set('recent', recent);
    render();
  } catch (e) {
    const offline = !navigator.onLine || e instanceof TypeError;
    $('#now').innerHTML = '<p class="err center">' + esc(offline ? 'Could not reach the weather service. Check your internet connection and try again.' : e.message) + '</p><p class="center"><button class="btn ghost" type="button" id="retry">Try again</button></p>';
    $('#now').querySelector('#retry').addEventListener('click', () => load(p));
    $('#hours-panel').hidden = true; $('#days-panel').hidden = true;
  }
}
function render() {
  $$('[data-unit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.unit === unit)));
  $('#recent').innerHTML = recent.map((r, i) => '<button type="button" data-r="' + i + '">' + esc(r.name) + '</button>').join('');
  if (!last || !place) return;
  const c = last.current, d = last.daily, deg = '°' + unit.toUpperCase();
  const [icon, desc] = code(c.weather_code, c.is_day);
  const time = (s) => s ? new Date(s).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '—';
  $('#now').innerHTML = '<p class="place">' + esc(place.name) + '</p><p class="muted small">' + esc(place.region || '') + '</p>'
    + '<div class="icon">' + icon + '</div><p class="temp">' + Math.round(c.temperature_2m) + deg + '</p><p class="desc">' + desc + ' · feels like ' + Math.round(c.apparent_temperature) + '°</p>'
    + '<div class="facts">'
    + '<div><small>High / Low</small><b>' + Math.round(d.temperature_2m_max[0]) + '° / ' + Math.round(d.temperature_2m_min[0]) + '°</b></div>'
    + '<div><small>Humidity</small><b>' + c.relative_humidity_2m + '%</b></div>'
    + '<div><small>Wind</small><b>' + Math.round(c.wind_speed_10m) + (unit === 'f' ? ' mph' : ' km/h') + '</b></div>'
    + '<div><small>Chance of rain</small><b>' + (d.precipitation_probability_max[0] ?? 0) + '%</b></div>'
    + '<div><small>Sunrise</small><b>' + time(d.sunrise[0]) + '</b></div>'
    + '<div><small>Sunset</small><b>' + time(d.sunset[0]) + '</b></div>'
    + '</div>';
  const nowIdx = Math.max(0, last.hourly.time.findIndex((t) => t >= c.time.slice(0, 13)));
  $('#hours').innerHTML = last.hourly.time.slice(nowIdx, nowIdx + 24).map((t, i) => {
    const k = nowIdx + i;
    return '<div><small>' + (i === 0 ? 'Now' : new Date(t).toLocaleTimeString(undefined, { hour: 'numeric' })) + '</small><span>' + code(last.hourly.weather_code[k], last.hourly.is_day[k])[0] + '</span><b>' + Math.round(last.hourly.temperature_2m[k]) + '°</b></div>';
  }).join('');
  const lo = Math.min(...d.temperature_2m_min), hi = Math.max(...d.temperature_2m_max), range = Math.max(1, hi - lo);
  $('#days').innerHTML = d.time.map((t, i) => {
    const name = i === 0 ? 'Today' : new Date(t + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' });
    const left = ((d.temperature_2m_min[i] - lo) / range) * 100, width = ((d.temperature_2m_max[i] - d.temperature_2m_min[i]) / range) * 100;
    const rain = d.precipitation_probability_max[i];
    return '<li><span><b>' + name + '</b>' + (rain >= 30 ? '<br><span class="rain">💧 ' + rain + '%</span>' : '') + '</span><span>' + code(d.weather_code[i])[0] + '</span>'
      + '<div class="span" aria-hidden="true"><i style="left:' + left + '%;width:' + Math.max(4, width) + '%"></i></div>'
      + '<span>' + Math.round(d.temperature_2m_min[i]) + '° – <b>' + Math.round(d.temperature_2m_max[i]) + '°</b></span></li>';
  }).join('');
  $('#hours-panel').hidden = false; $('#days-panel').hidden = false;
}
$('#search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#city').value.trim(); if (!name) return;
  try { const p = await findCity(name); $('#city').value = ''; load(p); }
  catch (err) { toast(err instanceof TypeError ? 'No internet connection.' : err.message, 3000); }
});
$('#locate').addEventListener('click', () => {
  if (!navigator.geolocation) { toast('Location is not available in this browser.'); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => load({ name: 'My location', region: pos.coords.latitude.toFixed(2) + ', ' + pos.coords.longitude.toFixed(2), lat: pos.coords.latitude, lon: pos.coords.longitude }),
    () => toast('Location permission was denied — search for your city instead.', 3000),
    { timeout: 10000 },
  );
});
$$('[data-unit]').forEach((b) => b.addEventListener('click', () => { unit = b.dataset.unit; store.set('unit', unit); if (place) load(place); else render(); }));
$('#recent').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) load(recent[Number(b.dataset.r)]); });
render();
if (place) load(place);
else findCity(CONFIG.city).then(load).catch((e) => { $('#now').innerHTML = '<p class="err center">' + esc(e instanceof TypeError ? 'Could not reach the weather service. Check your internet connection, then search for a city.' : e.message) + '</p>'; });
