/**
 * Runtime-independent JSDoc contracts for the DRF payloads used by the app.
 * DRF list endpoints may return either an array or {count,next,previous,results}.
 * Product lists are currently paginated (12 by default, maximum 48).
 *
 * @typedef {{count:number, next:string|null, previous:string|null, results:Array<ProductCard>}} Page
 * @typedef {{id:number,name_ar:string,slug:string,price:string|number,old_price:string|number|null,image_url:string|null,image_webp_url:string|null,image_webp_srcset:string|null,badge:string|null,availability:string,is_on_sale:boolean,is_new:boolean,is_limited:boolean,is_featured:boolean}} ProductCard
 * @typedef {ProductCard & {category:object|null,description_ar:string,details:string,sizes:Array<{name:string,order:number}>,colors:Array<{id:number,name_ar:string,hex:string,order:number}>,images:Array<{url:string|null,webp_url:string|null,webp_srcset:string|null,fallback_srcset:string|null,alt_text:string,order:number,color:number|null}>,in_stock:boolean,stock_quantity:number,video_url:string|null,video_thumbnail_url:string|null}} ProductDetail
 * @typedef {{id:number,status:string,session_key:string|null,items:Array<CartItem>,total_da:string|number}} Cart
 * @typedef {{id:number,product:number,quantity:number,selected_size:string|null,selected_color:string|null,unit_price_da_snapshot:string|number,product_name_snapshot_ar:string,sku_snapshot:string,line_total:string|number,product_image_url:string,product_origin:string}} CartItem
 * @typedef {{detail?:string, [field:string]:unknown}} ApiErrorPayload
 */

/** Accept both DRF pagination and unpaginated list responses. */
export function getPageResults(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.results)) return payload.results;
  return [];
}
