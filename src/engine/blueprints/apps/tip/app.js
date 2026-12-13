
// ---------------- Tip & bill splitter ----------------
const CUR = CONFIG.currency;
let tip = store.get('tip', 10), people = 1;
const fmt = (n) => CUR + (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
$('#cur1').textContent = CUR;
function calc() {
  const bill = Math.max(0, parseFloat($('#bill').value) || 0);
  const custom = $('#custom').value.trim();
  const pct = custom !== '' ? Math.min(100, Math.max(0, parseFloat(custom) || 0)) : tip;
  const tipAmt = bill * pct / 100;
  let each = (bill + tipAmt) / people;
  if ($('#round').checked) each = Math.ceil(each);
  const total = $('#round').checked ? each * people : bill + tipAmt;
  $$('[data-tip]').forEach((b) => b.setAttribute('aria-pressed', String(custom === '' && Number(b.dataset.tip) === tip)));
  $('#people').textContent = String(people);
  $('#minus').disabled = people <= 1;
  $('#each').textContent = fmt(each);
  $('#tipAmt').textContent = fmt(total - bill);
  $('#total').textContent = fmt(total);
  $('#tipEach').textContent = fmt((total - bill) / people);
}
$$('[data-tip]').forEach((b) => b.addEventListener('click', () => { tip = Number(b.dataset.tip); store.set('tip', tip); $('#custom').value = ''; calc(); }));
['bill', 'custom', 'round'].forEach((id) => $('#' + id).addEventListener('input', calc));
$('#minus').addEventListener('click', () => { people = Math.max(1, people - 1); calc(); });
$('#plus').addEventListener('click', () => { people = Math.min(50, people + 1); calc(); });
$('#reset').addEventListener('click', () => { $('#bill').value = ''; $('#custom').value = ''; $('#round').checked = false; people = 1; calc(); $('#bill').focus(); });
calc();
