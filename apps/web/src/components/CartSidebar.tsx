'use client';

import type { OrderView, ViewCartOutput } from '@twiggy/shared';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Minus,
  PanelRightClose,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { parseDishVariant } from '@/lib/dish-grouping';
import { getDishImage } from '@/lib/food-images';
import { LiveOrderTracker } from './LiveOrderTracker';
import { SafeFoodImage } from './SafeFoodImage';

interface CartSidebarProps {
  token: string;
  cartData: ViewCartOutput | null;
  orders: OrderView[];
  busy: boolean;
  onUpdateQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
  onRefreshOrders: () => void;
  desktopOpen?: boolean;
  onCollapseDesktop?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

function CartSidebarBody({
  token,
  cartData,
  orders,
  busy,
  onUpdateQty,
  onClearCart,
  onRefreshOrders,
  onCollapseDesktop,
  onCloseMobile,
}: Omit<CartSidebarProps, 'mobileOpen' | 'desktopOpen'>) {
  const cart = cartData?.cart;
  const activeOrders = orders.filter(
    (o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED',
  );
  const pastOrders = orders
    .filter((o) => o.status === 'DELIVERED' || o.status === 'CANCELLED')
    .slice(0, 3);

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-[#EFE5DA] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-xl bg-[#FFEFE6] text-[#F36B43] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-3.5 h-3.5" />
          </span>
          <h2 className="font-display font-bold text-sm text-[#111111] truncate">Live Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F36B43] text-white leading-none">
              {cart.item_count}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {cart && cart.item_count > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onClearCart}
              className="text-xs font-medium text-[#858585] hover:text-red-600 inline-flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
          {onCollapseDesktop && (
            <button
              type="button"
              onClick={onCollapseDesktop}
              title="Collapse Live Cart"
              aria-label="Collapse Live Cart"
              className="hidden lg:inline-flex w-7 h-7 rounded-full hover:bg-[#FFF3EA] text-[#57534E] hover:text-[#111111] items-center justify-center transition-colors"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close cart drawer"
              className="lg:hidden w-7 h-7 rounded-full hover:bg-[#FFF3EA] text-[#57534E] hover:text-[#111111] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 space-y-4 flex-1 overflow-y-auto">
        {!cart || cart.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E6D9CC] bg-[#FFFBF7] px-5 py-7 text-center">
            <div className="w-10 h-10 rounded-2xl bg-[#FFEFE6] text-[#F36B43] flex items-center justify-center mx-auto mb-2.5">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <p className="font-display text-sm font-bold text-[#111111]">Your cart is empty</p>
            <p className="text-xs text-[#6B6560] mt-1 leading-relaxed">
              Add dishes from Genie&apos;s recommendations or ask Genie to build a meal within your
              budget.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Restaurant + ETA bar */}
            <div className="flex items-center justify-between gap-2 text-xs">
              {cart.restaurant_id ? (
                <Link
                  href={`/restaurants/${encodeURIComponent(cart.restaurant_id)}`}
                  onClick={onCloseMobile}
                  className="font-display font-bold text-[#111111] hover:text-[#F36B43] transition-colors truncate"
                >
                  {cart.restaurant_name}
                </Link>
              ) : (
                <span className="font-display font-bold text-[#111111] truncate">
                  {cart.restaurant_name}
                </span>
              )}
              {cart.estimated_delivery_minutes !== null && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B6560] shrink-0">
                  <Clock className="w-3 h-3 text-[#F36B43]" />~{cart.estimated_delivery_minutes}m
                </span>
              )}
            </div>

            {/* Compact Item Rows */}
            <div className="divide-y divide-[#F4ECE3] border border-[#EDE3D8] rounded-2xl overflow-hidden bg-white">
              {cart.items.map((item) => {
                const parsed = parseDishVariant(item.dish_name);
                const thumbSrc = getDishImage(item.dish_id, item.dish_name);

                return (
                  <div key={item.dish_id} className="p-2.5 flex items-center gap-2.5">
                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#F7F1E9] shrink-0">
                      <SafeFoodImage
                        src={thumbSrc}
                        alt={parsed.baseName}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[#111111] truncate">
                          {parsed.baseName}
                        </span>
                        {parsed.isExplicitVariant && (
                          <span className="rounded-full bg-[#FFF2EB] text-[#C84A24] px-1.5 py-0.5 text-[9.5px] font-semibold shrink-0">
                            {parsed.variantLabel}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#78716C] mt-0.5 flex items-center justify-between gap-2">
                        <span>
                          ₹{item.unit_price}
                          {item.jain_friendly ? ' · Jain' : ''}
                        </span>
                        <span className="font-semibold text-[#111111]">₹{item.line_total}</span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1 rounded-full bg-[#FFF6F0] border border-[#F0D7C5] px-1 py-0.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                            aria-label={`Decrease quantity of ${item.dish_name}`}
                            className="w-5 h-5 rounded-full bg-white hover:bg-[#F36B43] text-[#F36B43] hover:text-white flex items-center justify-center transition-colors disabled:opacity-50"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="w-5 text-center text-[11px] font-bold text-[#111111]">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                            aria-label={`Increase quantity of ${item.dish_name}`}
                            className="w-5 h-5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white flex items-center justify-center transition-colors disabled:opacity-50"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdateQty(item.dish_id, 0)}
                          aria-label={`Remove ${item.dish_name}`}
                          className="text-[11px] text-[#858585] hover:text-red-600 inline-flex items-center gap-0.5 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Price Breakdown */}
            <div className="rounded-2xl bg-[#FFF8F1] border border-[#EDE3D8] p-3.5 space-y-1.5 text-xs">
              <div className="flex justify-between text-[#6B6560]">
                <span>Subtotal</span>
                <span className="font-medium text-[#252525]">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-[#6B6560]">
                <span>Delivery fee</span>
                <span className={cart.delivery_fee === 0 ? 'font-semibold text-[#26845B]' : 'font-medium text-[#252525]'}>
                  {cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}
                </span>
              </div>
              <div className="flex justify-between text-[#6B6560]">
                <span>GST (5%)</span>
                <span className="font-medium text-[#252525]">₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between font-display font-bold text-sm text-[#111111] pt-2 border-t border-[#E9DFD4]">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            {cartData?.exceeds_budget && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>Exceeds your saved budget of ₹{cartData.user_budget}.</span>
              </div>
            )}

            {cartData?.requires_high_value_confirmation && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  Orders above ₹2,000 require an extra confirmation step before placing.
                </span>
              </div>
            )}

            {/* Open Cart & Checkout CTAs */}
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <Link
                href="/cart"
                onClick={onCloseMobile}
                className="rounded-xl border border-[#E5D9CC] hover:border-[#111111] bg-white py-2.5 text-center text-xs font-semibold text-[#252525] transition-colors"
              >
                Open Cart
              </Link>
              <Link
                href="/checkout"
                onClick={onCloseMobile}
                className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] py-2.5 text-center text-xs font-semibold text-white inline-flex items-center justify-center gap-1 shadow-xs transition-colors"
              >
                Checkout <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}

        {/* Active Order Tracking */}
        {activeOrders.length > 0 && (
          <div className="space-y-2.5 pt-3 border-t border-[#EFE5DA]">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#858585]">
                Live Order Tracking
              </h3>
              <Link
                href="/orders"
                onClick={onCloseMobile}
                className="text-[11px] font-semibold text-[#F36B43] hover:underline"
              >
                All orders
              </Link>
            </div>
            {activeOrders.map((order) => (
              <div key={order.order_id} className="space-y-1.5">
                <LiveOrderTracker
                  orderId={order.order_id}
                  token={token}
                  initialOrder={order}
                  onOrderChanged={onRefreshOrders}
                />
                <div className="flex items-center justify-end gap-3 text-[11px]">
                  <Link
                    href={`/orders/${encodeURIComponent(order.order_id)}/track`}
                    onClick={onCloseMobile}
                    className="font-semibold text-[#F36B43] hover:underline"
                  >
                    Full tracker
                  </Link>
                  <Link
                    href={`/orders/${encodeURIComponent(order.order_id)}`}
                    onClick={onCloseMobile}
                    className="font-medium text-[#6B6560] hover:text-[#111111]"
                  >
                    Receipt
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Recent Orders */}
        {pastOrders.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-[#EFE5DA]">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#858585]">
              Recent Orders
            </h3>
            {pastOrders.map((order) => (
              <Link
                key={order.order_id}
                href={`/orders/${encodeURIComponent(order.order_id)}`}
                onClick={onCloseMobile}
                className="block rounded-xl border border-[#EDE3D8] hover:border-[#F36B43] bg-[#FFFBF7] p-2.5 text-xs space-y-0.5 transition-colors"
              >
                <div className="flex justify-between font-semibold text-[#111111]">
                  <span className="truncate">{order.restaurant_name}</span>
                  <span className="shrink-0 ml-2">₹{order.total}</span>
                </div>
                <div className="text-[11px] text-[#6B6560] truncate">
                  {order.items.map((i) => `${i.quantity}x ${i.dish_name}`).join(', ')}
                </div>
                <div className="text-[10px] font-medium text-[#858585]">{order.status}</div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function CartSidebar(props: CartSidebarProps) {
  const { desktopOpen = true, onCollapseDesktop, mobileOpen = false, onCloseMobile, ...rest } = props;

  return (
    <>
      {/* Desktop Collapsible Right Sidebar */}
      {desktopOpen && (
        <aside className="hidden lg:flex lg:flex-col w-[360px] xl:w-[390px] shrink-0 h-full border-l border-[#EDE3D8] bg-white overflow-hidden animate-genie-in">
          <CartSidebarBody {...rest} onCollapseDesktop={onCollapseDesktop} />
        </aside>
      )}

      {/* Mobile / Tablet Collapsible Slide-Over Drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Live Cart Drawer"
        >
          <div
            aria-hidden="true"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-sm h-full bg-white shadow-2xl border-l border-[#EDE3D8] flex flex-col">
            <CartSidebarBody {...rest} onCloseMobile={onCloseMobile} />
          </div>
        </div>
      )}
    </>
  );
}
