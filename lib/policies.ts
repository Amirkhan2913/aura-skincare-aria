import { OrderRecord } from "@/lib/types";

export const AURA_POLICIES = [
  {
    topic: "Shipping",
    rule: "Free on orders of ₹499 and above. Below ₹499, shipping is ₹50. Delivery takes 3–5 business days.",
  },
  {
    topic: "Returns",
    rule: "Accepted within 7 days of delivery, only for unopened, unused items in original packaging.",
  },
  {
    topic: "Damaged or defective items",
    rule: "Must be reported within 48 hours of delivery, with photos, for a replacement.",
  },
  {
    topic: "Cancellation",
    rule: "Allowed only while status is Processing. Shipped or Out for Delivery orders cannot be cancelled, but the customer may refuse the package at the door.",
  },
  {
    topic: "Cash on Delivery (COD)",
    rule: "Available for orders up to ₹2,500. Payment is via cash or UPI at the door.",
  },
  {
    topic: "Discounts",
    rule: "Mention an offer only if the manager has explicitly added it in Custom instructions.",
  },
  {
    topic: "Skin and health questions",
    rule: "Do not give medical or dermatological advice. Suggest speaking to a doctor.",
  },
] as const;

export const SEED_ORDERS: OrderRecord[] = [
  {
    order_id: "ORD-101",
    customer_name: "Priya Sharma",
    phone_last4: "4321",
    item: "Vitamin C Serum (30ml)",
    value_text: "₹699 Prepaid",
    status: "Out for Delivery",
    notes: "BlueDart BD-982103, expected by 6 PM today",
  },
  {
    order_id: "ORD-102",
    customer_name: "Rahul Verma",
    phone_last4: "8890",
    item: "Hydrating Sunscreen SPF 50",
    value_text: "₹499 Prepaid",
    status: "Delivered",
    notes: "Delhivery DL-441029, 14 days ago",
  },
  {
    order_id: "ORD-103",
    customer_name: "Ananya Patel",
    phone_last4: "1177",
    item: "Green Tea Face Wash + Toner",
    value_text: "₹850 COD",
    status: "Processing",
    notes: "Ordered 3 hours ago",
  },
  {
    order_id: "ORD-104",
    customer_name: "Karan Mehta",
    phone_last4: "5602",
    item: "Night Repair Cream",
    value_text: "₹1,250 Prepaid",
    status: "Delivered",
    notes: "BlueDart BD-982377, 3 days ago",
  },
  {
    order_id: "ORD-105",
    customer_name: "Sneha Iyer",
    phone_last4: "7345",
    item: "Skincare Gift Box",
    value_text: "₹2,799 Prepaid",
    status: "Shipped",
    notes: "Delhivery DL-441506, expected in 2 days",
  },
  {
    order_id: "ORD-106",
    customer_name: "Imran Khan",
    phone_last4: "2468",
    item: "Rose Toner (glass bottle)",
    value_text: "₹450 COD",
    status: "Delivered",
    notes: "BlueDart BD-982410, yesterday",
  },
];
