// Quick-order module for the product page — mirrors the checkout logic in
// cart-page.js (wilaya/baladia, validation, submit, thanks overlay) but
// scoped to the "qo-" prefixed fields inside the inline #quick-order form.
import { API } from './config.js';
import { apiFetch } from './api.js';
import { formatPrice, isValidAlgerianPhone } from './utils.js';

let _wilayas = [];
let _selectedWilaya = null;
let _hubs = [];
let _shippingType = 'home';
let _isSubmitting = false;
let _thanksMsg = '';

function _esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getShippingType() {
  return _shippingType;
}

export function calcShipping() {
  if (!_selectedWilaya) return 700;
  return _shippingType === 'desk'
    ? parseFloat(_selectedWilaya.shipping_price_desk_da || 450)
    : parseFloat(_selectedWilaya.shipping_price_home_da || 700);
}

async function _loadWilayas(onChange) {
  try {
    const res = await fetch(`${API}/shop/wilayas/`);
    if (res.ok) _wilayas = await res.json();
  } catch { /* graceful */ }

  const wilayaEl = document.getElementById('qo-field-wilaya');
  if (!wilayaEl) return;

  wilayaEl.innerHTML = '<option value="">— اختر الولاية —</option>'
    + _wilayas.map((w, i) => `<option value="${w.id}" data-idx="${i}">(${w.code}) ${w.name_ar}</option>`).join('');

  wilayaEl.addEventListener('change', async () => {
    const idx = wilayaEl.selectedOptions[0]?.dataset.idx;
    _selectedWilaya = idx !== undefined ? _wilayas[parseInt(idx, 10)] : null;
    onChange();
    await Promise.all([
      _loadBaladias(wilayaEl.value),
      _loadHubs(wilayaEl.value),
    ]);
  });
}

async function _loadBaladias(wilayaId) {
  const baladiaEl = document.getElementById('qo-field-baladia');
  if (!baladiaEl) return;

  baladiaEl.innerHTML = '<option value="">جاري التحميل…</option>';

  if (!wilayaId) {
    baladiaEl.innerHTML = '<option value="">— اختر البلدية —</option>';
    return;
  }

  try {
    const res = await fetch(`${API}/shop/baladias/?wilaya_id=${wilayaId}`);
    const data = res.ok ? await res.json() : [];
    baladiaEl.innerHTML = '<option value="">— اختر البلدية —</option>'
      + data.map((b) => `<option value="${b.id}" data-name="${_esc(b.name_ar)}">${b.name_ar}</option>`).join('');
  } catch {
    baladiaEl.innerHTML = '<option value="">— اختر البلدية —</option>';
  }
}

async function _loadHubs(wilayaId) {
  _hubs = [];
  const hubEl = document.getElementById('qo-field-hub');
  if (!hubEl) return;

  hubEl.innerHTML = '<option value="">جاري التحميل…</option>';

  if (!wilayaId) {
    hubEl.innerHTML = '<option value="">— اختر المكتب —</option>';
    return;
  }

  try {
    const res = await fetch(`${API}/shop/hubs/?wilaya_id=${wilayaId}`);
    _hubs = res.ok ? await res.json() : [];
    hubEl.innerHTML = '<option value="">— اختر المكتب —</option>'
      + _hubs.map((h) => {
        const suffix = h.district ? ` — ${h.district}` : (h.street ? ` — ${h.street}` : '');
        return `<option value="${h.id}" data-name="${_esc(h.name)}">${_esc(h.name)}${_esc(suffix)}</option>`;
      }).join('');
  } catch {
    hubEl.innerHTML = '<option value="">— اختر المكتب —</option>';
  }
}

function _wireShippingToggle(onChange) {
  document.querySelectorAll('#quick-order .shipping-type-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#quick-order .shipping-type-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      _shippingType = btn.dataset.type;
      document.getElementById('qo-form-grid')?.classList.toggle('desk-mode', _shippingType === 'desk');
      onChange();
      if (_shippingType === 'desk' && _selectedWilaya && !_hubs.length) {
        _loadHubs(document.getElementById('qo-field-wilaya')?.value);
      }
    });
  });
}

function _validate() {
  const name      = document.getElementById('qo-field-name')?.value.trim() || '';
  const phone     = document.getElementById('qo-field-phone')?.value.trim() || '';
  const wilayaId  = document.getElementById('qo-field-wilaya')?.value;
  const baladiaId = document.getElementById('qo-field-baladia')?.value;
  const hubId     = document.getElementById('qo-field-hub')?.value;

  if (name.length < 2) return 'يُرجى إدخال الاسم الكامل (حرفان على الأقل).';
  if (!phone) return 'يُرجى إدخال رقم الهاتف.';
  if (!isValidAlgerianPhone(phone)) return 'يُرجى إدخال رقم هاتف جزائري صحيح (مثال: 0781612093).';
  if (_shippingType === 'home') {
    if (!wilayaId) return 'يُرجى اختيار الولاية.';
    if (!baladiaId) return 'يُرجى اختيار البلدية.';
  } else {
    if (!wilayaId) return 'يُرجى اختيار الولاية.';
    if (!hubId) return 'يُرجى اختيار مكتب التوصيل.';
  }
  return null;
}

// Loads wilayas + wires the home/desk toggle. `onChange` re-renders the
// caller's total whenever shipping cost changes.
export function initOrderForm(onChange) {
  _loadWilayas(onChange);
  _wireShippingToggle(onChange);
}

export async function placeQuickOrder({ cartId, onSuccess }) {
  if (_isSubmitting) return;

  const errEl = document.getElementById('qo-form-error');
  if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

  const err = _validate();
  if (err) {
    if (errEl) { errEl.textContent = err; errEl.style.display = 'block'; }
    return;
  }

  if (!cartId) {
    if (errEl) { errEl.textContent = 'لم يتم العثور على السلة، يُرجى إعادة المحاولة.'; errEl.style.display = 'block'; }
    return;
  }

  const wilayaEl  = document.getElementById('qo-field-wilaya');
  const baladiaEl = document.getElementById('qo-field-baladia');
  const hubEl     = document.getElementById('qo-field-hub');
  const selectedWilayaName  = wilayaEl?.selectedOptions[0]?.textContent?.replace(/^\(\d+\)\s*/, '').trim() || '';
  const selectedBaladiaName = baladiaEl?.selectedOptions[0]?.dataset.name || '';

  const payload = {
    cart_id:       cartId,
    shipping_da:   calcShipping(),
    shipping_type: _shippingType,
    full_name:     document.getElementById('qo-field-name')?.value.trim() || '',
    phone:         document.getElementById('qo-field-phone')?.value.trim() || '',
    city:          selectedWilayaName,
    baladia:       _shippingType === 'home' ? selectedBaladiaName : '',
    wilaya_id:     wilayaEl?.value ? parseInt(wilayaEl.value, 10) : null,
    baladia_id:    _shippingType === 'home' && baladiaEl?.value ? parseInt(baladiaEl.value, 10) : null,
    hub_id:        _shippingType === 'desk' && hubEl?.value ? parseInt(hubEl.value, 10) : null,
  };

  const btn = document.getElementById('qo-confirm-btn');
  // Restore whatever label was showing before submit (e.g. "تأكيد الطلب ×
  // 2") rather than a hardcoded string — product.js keeps that label in
  // sync with the actual qty, and this function has no business knowing it.
  const originalLabel = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '...'; }
  _isSubmitting = true;

  try {
    const res = await apiFetch('/orders/', { method: 'POST', body: payload });
    const data = await res.json();

    if (!res.ok) {
      const msg = data?.detail || Object.values(data)?.[0]?.[0] || 'حدث خطأ، يُرجى المحاولة مجدداً.';
      if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
      if (btn) { btn.disabled = false; btn.textContent = originalLabel; }
      _isSubmitting = false;
      return;
    }

    if (btn) { btn.disabled = false; btn.textContent = originalLabel; }
    _isSubmitting = false;
    onSuccess(data);
  } catch {
    if (errEl) { errEl.textContent = 'حدث خطأ في الاتصال، يُرجى المحاولة مجدداً.'; errEl.style.display = 'block'; }
    if (btn) { btn.disabled = false; btn.textContent = originalLabel; }
    _isSubmitting = false;
  }
}

export async function loadThanksMsg() {
  try {
    const res = await fetch(`${API}/orders/thanks-message/`);
    if (res.ok) {
      const data = await res.json();
      _thanksMsg = data.body || '';
    }
  } catch { /* graceful */ }
}

export function showThanksOverlay(order, redirectUrl = '/shop.html') {
  const overlay  = document.getElementById('thanks-overlay');
  const orderNum = document.getElementById('thanks-order-num');
  const msgEl    = document.getElementById('thanks-msg');
  const totalEl  = document.getElementById('thanks-total');
  const bar      = document.getElementById('thanks-countdown-bar');

  if (orderNum) orderNum.textContent = `رقم الطلب: ${order.order_number || ''}`;
  if (msgEl)    msgEl.textContent    = _thanksMsg || 'سيتواصل معك فريقنا قريباً لتأكيد طلبك وتحديد موعد التوصيل.';
  if (totalEl)  totalEl.textContent  = order.grand_total_da ? `الإجمالي: ${formatPrice(order.grand_total_da)}` : '';

  if (overlay) { overlay.style.display = 'flex'; overlay.removeAttribute('aria-hidden'); }

  const DURATION = 4000;
  if (bar) {
    bar.style.transition = `transform ${DURATION}ms linear`;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { bar.style.transform = 'scaleX(0)'; });
    });
  }

  setTimeout(() => { window.location.href = redirectUrl; }, DURATION);
}
