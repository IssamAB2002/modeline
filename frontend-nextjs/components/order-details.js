import Link from "next/link";
import { formatPrice, orderStatusLabel } from "@/lib/format";

// Order summary in the cart page's panel styles (static had no order page).
// No hooks, so both the server page and the client OrderLookup can render it.

const SHIPPING_TYPE_LABELS = { home: "توصيل للبيت", desk: "مكتب التوصيل" };

function DetailRow({ label, value }) {
  if (!value) return null;
  return (
    <div className="summary-row">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export function OrderDetails({ order }) {
  const items = order.items || [];
  const shipping = parseFloat(order.shipping_da);
  const place = [order.city, order.baladia].filter(Boolean).join(" — ");

  return (
    <div className="cart-layout">
      <section className="cart-main">
        <div className="cart-panel">
          <div className="cart-panel-title">المنتجات</div>
          {items.map((item) => {
            const meta = [
              item.selected_size_snapshot ? `مقاس: ${item.selected_size_snapshot}` : "",
              item.selected_color_snapshot ? `لون: ${item.selected_color_snapshot}` : "",
            ].filter(Boolean).join(" — ");
            return (
              <div className="cart-item cart-item--no-img" key={item.id}>
                <div className="cart-item-info">
                  <div className="cart-item-name">{item.product_name_snapshot_ar}</div>
                  {meta && <div className="cart-item-meta"><span>{meta}</span></div>}
                  <div className="cart-item-meta"><span>الكمية: {item.quantity}</span></div>
                </div>
                <div className="cart-item-right">
                  <div className="cart-item-price">{formatPrice(item.line_total)}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="cart-panel">
          <div className="cart-panel-title">معلومات التوصيل</div>
          <div className="summary-rows">
            <DetailRow label="الاسم" value={order.full_name} />
            <DetailRow label="الهاتف" value={order.phone} />
            <DetailRow label="طريقة التوصيل" value={SHIPPING_TYPE_LABELS[order.shipping_type]} />
            <DetailRow label="الولاية / البلدية" value={place} />
            <DetailRow label="العنوان" value={order.address_line} />
            <DetailRow label="ملاحظات" value={order.notes} />
          </div>
        </div>
      </section>

      <aside className="cart-sidebar">
        <div className="cart-panel cart-summary-panel">
          <div className="cart-panel-title">ملخص الطلب</div>
          <div className="summary-rows">
            <DetailRow label="رقم الطلب" value={order.order_number} />
            <DetailRow label="الحالة" value={orderStatusLabel(order.status)} />
            <div className="summary-row">
              <span>المجموع الجزئي</span>
              <span>{formatPrice(order.subtotal_da || 0)}</span>
            </div>
            <div className="summary-row">
              <span>رسوم التوصيل</span>
              <span>{shipping === 0 ? "مجاني" : formatPrice(order.shipping_da || 0)}</span>
            </div>
            <div className="summary-row summary-total">
              <span>الإجمالي</span>
              <span id="total-val">{formatPrice(order.grand_total_da || 0)}</span>
            </div>
          </div>
          <Link href="/shop" className="cart-continue-btn">← متابعة التسوق</Link>
        </div>
      </aside>
    </div>
  );
}
