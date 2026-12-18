// The shop's content: products, prices, ids and the catalog the "Add product"
// button draws from.

import type { NavLink } from '../../shared/molecules/NavLinks';
import type { FooterLink } from '../../shared/organisms/Footer';

/** A value shown to people beside the value the tag carries. */
export interface Labelled {
  value: string;
  label: string;
}

/** A choice shown with a hint, such as a delivery method and its days. */
export interface Choice extends Labelled {
  hint?: string;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  flag?: Labelled;
  imageAlt?: string;
}

export interface CartItem {
  id: string;
  name: string;
  color: Labelled;
  size: Labelled;
  price: number;
  currency: string;
  imageAlt: string;
}

export interface SummaryLine {
  label: string;
  property: string;
  amount: number;
  currency?: string;
  emphasis?: boolean;
}

export const navLinks: NavLink[] = [
  { label: 'Promotion', href: '#promotion' },
  { label: 'Recommendations', href: '#recommendations' },
  { label: 'Product', href: '#product' },
  { label: 'Checkout', href: '#checkout' },
  { label: 'Order', href: '#order' },
];

/** The cart's value in the header, sent as the `cart_value` global. */
export const cartValue = 249;

/** The shop's one currency. */
export const shopCurrency = 'EUR';

// Both calls to action send `promotion click` with the promotion's data and
// their own `cta`.
export interface PromotionContent {
  id: string;
  name: string;
  slot: string;
  text: string;
  category: string;
  primaryCta: string;
  secondaryCta: string;
}

// Id and slot as in getEvent('promotion visible'), the same promotion.
export const promotion: PromotionContent = {
  id: 'promo_autumn26',
  name: 'Setting up tracking easily',
  slot: 'hero',
  text: 'Open your console to see how we measure.',
  category: 'analytics',
  primaryCta: 'Get started',
  secondaryCta: 'Learn more',
};

const recommendationAlt =
  'Front of zip tote bag with white canvas, black canvas straps and handle, and black zipper pulls.';

// Ids are never all digits: a tag value of digits arrives as a number.
export const recommendations: Product[] = [
  {
    id: 'rcksnck',
    name: 'Everyday Ruck Snack',
    price: 210,
    imageAlt: recommendationAlt,
  },
  {
    id: 'prtypnts',
    name: 'Party pants',
    price: 217,
    imageAlt: recommendationAlt,
  },
  {
    id: 'cc',
    name: 'Cool Cap',
    price: 39,
    flag: { value: 'schnapper', label: 'Schnapper' },
    imageAlt: recommendationAlt,
  },
  { id: 'hdy', name: 'Hoodie', price: 59, imageAlt: recommendationAlt },
];

/** The price filter over the recommendations: one option, below €100. */
export const priceOptions = [{ value: 'under 100', label: 'Under €100' }];

export const demoCatalog: Array<{ name: string; price: number }> = [
  { name: 'Sunny Sneakers', price: 89 },
  { name: 'Cosy Hoodie', price: 59 },
  { name: 'Trail Bottle', price: 24 },
  { name: 'Desk Lamp', price: 45 },
  { name: 'Canvas Tote', price: 32 },
  { name: 'Wool Socks', price: 14 },
];

/**
 * The product the static demo's addProduct() appends as its `count`th one
 * (1-based): it cycles through the catalog and numbers name and id.
 */
export function createDemoProduct(count: number): Product {
  const index = (count - 1) % demoCatalog.length;
  const item = demoCatalog[index];
  const name = `${item.name} #${count}`;
  return {
    id: `P${1000 + count}`,
    name,
    price: item.price,
    imageAlt: name,
  };
}

export interface ProductDetailContent {
  id: string;
  name: string;
  category: string[];
  price: number;
  currency: string;
  rating: number;
  reviews: number;
  availability: Labelled;
  description: string;
  guarantee: string;
  imageAlt: string;
}

export const productDetail: ProductDetailContent = {
  id: 'rcksnck',
  name: 'Everyday Ruck Snack',
  category: ['Travel', 'Bags'],
  price: 210,
  currency: 'EUR',
  rating: 4,
  reviews: 1624,
  availability: {
    value: 'in_stock',
    label: 'In stock and ready to ship',
  },
  description:
    "Don't compromise on snack-carrying capacity with this lightweight and spacious bag. The drawstring top keeps all your favorite chips, crisps, fries, biscuits, crackers, and cookies secure.",
  guarantee: 'Lifetime Guarantee',
  imageAlt:
    'Model wearing light green backpack with black canvas straps and front zipper pouch.',
};

export const checkoutFields = {
  countries: ['United States', 'Canada', 'Mexico'],
};

// The cart: 210 + 39 makes the header's cart value of 249.
export const cartItems: CartItem[] = [
  {
    id: 'rcksnck',
    name: 'Everyday Ruck Snack',
    color: { value: 'black', label: 'Black' },
    size: { value: 'large', label: 'Large' },
    price: 210,
    currency: 'EUR',
    imageAlt: "Front of men's Everyday Ruck Snack in black.",
  },
  {
    id: 'cc',
    name: 'Cool Cap',
    color: { value: 'green', label: 'Green' },
    size: { value: 'onesize', label: 'One-Size' },
    price: 39,
    currency: 'EUR',
    imageAlt: "Front of men's Cool Cap in green.",
  },
];

// Prices include 19 percent VAT, as in getEvent(): the tax is part of the
// subtotal, so the total is subtotal and shipping.
export const checkoutSummary: SummaryLine[] = [
  { label: 'Subtotal', property: 'value', amount: 249, currency: 'EUR' },
  { label: 'Shipping', property: 'shipping', amount: 5, currency: 'EUR' },
  {
    label: 'Including 19% VAT',
    property: 'tax',
    amount: 39.76,
    currency: 'EUR',
  },
  {
    label: 'Total',
    property: 'total',
    amount: 254,
    currency: 'EUR',
    emphasis: true,
  },
];

/** The cart's subtotal, the value of `cart view`. */
export const cartSummary: SummaryLine[] = checkoutSummary.slice(0, 1);

export const deliveryOptions: Choice[] = [
  { value: 'standard', label: 'Standard', hint: '4 to 10 business days' },
  { value: 'express', label: 'Express', hint: '2 to 5 business days' },
];

export const paymentOptions: Choice[] = [
  { value: 'card', label: 'Card' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'invoice', label: 'Invoice' },
];

// The completed order is the cart, checked out.
export const orderItems: CartItem[] = cartItems;

export interface OrderContent {
  id: string;
  status: string;
  title: string;
  text: string;
  trackingNumber: string;
  summary: SummaryLine[];
  address: { lines: string[]; city: string; country: string };
  payment: { brand: string; ending: string; expires: string };
}

export const order: OrderContent = {
  id: '0rd3r1d',
  status: 'Payment successful',
  title: 'Thanks for ordering',
  text: "We appreciate your order, we're currently processing it. So hang tight and we'll send you confirmation very soon!",
  trackingNumber: '51547878755545848512',
  summary: [
    { label: 'Subtotal', property: 'value', amount: 249, currency: 'EUR' },
    { label: 'Shipping', property: 'shipping', amount: 5 },
    { label: 'Including 19% VAT', property: 'tax', amount: 39.76 },
    { label: 'Total', property: 'total', amount: 254, emphasis: true },
  ],
  address: {
    lines: ['elbwalker GmbH', 'Gerhofstraße 1-3'],
    city: '20354 Hamburg',
    country: 'Germany',
  },
  payment: { brand: 'Visa', ending: '1337', expires: '12 / 42' },
};

// The demo's footer links lead nowhere.
export const footerLinks: FooterLink[] = [
  'About',
  'Blog',
  'Jobs',
  'Press',
  'Accessibility',
  'Partners',
].map((label) => ({ label, href: '#' }));

export const copyright = '© Your Company, Inc. All rights reserved.';
