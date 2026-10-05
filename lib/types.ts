// The whole network is one document (`Db`): roofing companies, suppliers, their people, the supplier's catalogue,
// an append-only stock ledger, orders between them, restock purchase orders and notifications.
// On-hand stock is never stored: it is the sum of the ledger per (supplier, sku).

export type OrgKind = "roofer" | "supplier" | "platform";
export type Org = {
  id: string; kind: OrgKind; name: string; short: string; town: string; phone: string; color: string;
  code?: string; // supplier's order-number prefix, e.g. "HR" → HR-1042
  preferred?: string; // roofer's usual supplier (pre-selected when ordering)
  trusted?: string[]; // roofer's trusted suppliers (account holders): ordered from first, shown first
};

export type RooferRole = "owner" | "office" | "crew";
export type SupplierRole = "manager" | "counter" | "yard" | "driver";
export type Role = RooferRole | SupplierRole | "platform";
export type User = { id: string; orgId: string; name: string; role: Role };

export type Product = {
  sku: string;
  supplierId: string;
  name: string;
  category: string;
  unit: string; // what one counts: "slate", "roll", "length", "bag" ...
  price: number; // £ per unit, trade, ex VAT
  location: string; // yard bay / shelf
  minLevel: number; // never let available stock fall below this
  leadDays: number; // days from ordering to arriving in the yard
  restockPack: number; // the manufacturer sells in multiples of this
  vendor: string; // who the supplier buys it from
  active: boolean;
};

export type MovementKind = "opening" | "receive" | "dispatch" | "adjust" | "count" | "return";
export type Movement = {
  id: string;
  at: string; // ISO
  supplierId: string;
  sku: string;
  qty: number; // + into the yard, - out of it
  kind: MovementKind;
  ref?: string; // order or purchase order id
  by: string; // user id
  note?: string;
};

export type OrderStatus = "submitted" | "accepted" | "picking" | "ready" | "dispatched" | "delivered" | "collected" | "cancelled";
export type Channel = "app" | "phone" | "counter" | "email";

export type OrderLine = {
  sku: string;
  qty: number; // what the roofer asked for
  picked?: number; // what the yard actually put aside (set when ticked in the pick list)
  pickedBy?: string;
  shortReason?: string; // required when picked < qty
  sub?: { sku: string; qty: number; status: "proposed" | "approved" | "declined"; note?: string }; // substitute offered by the supplier
  received?: number; // what the roofer confirmed arrived
};

export type OrderEvent = { at: string; by: string; kind: string; text: string };

export type Order = {
  id: string; // e.g. HR-1042
  supplierId: string;
  rooferId: string;
  placedBy: string; // user id (roofer staff, or supplier counter staff for phone orders)
  channel: Channel;
  jobRef: string;
  siteAddress: string;
  fulfilment: "delivery" | "collect";
  neededBy: string; // YYYY-MM-DD
  window: "am" | "pm" | "any";
  notes: string;
  status: OrderStatus;
  lines: OrderLine[];
  events: OrderEvent[];
  createdAt: string;
  updatedAt: string;
  van?: string;
  podName?: string; // proof of delivery: who signed for it
  podPhoto?: string; // proof of delivery photo (storage key), taken by the driver
  podAt?: string;
  receipt?: { at: string; by: string; allGood: boolean; note?: string };
  issue?: { open: boolean; text: string; at: string; resolvedAt?: string; resolution?: string };
};

export type PurchaseOrder = {
  id: string; // PO-2001
  supplierId: string;
  vendor: string;
  lines: { sku: string; qty: number; received?: number }[];
  status: "draft" | "sent" | "received" | "cancelled";
  auto?: boolean; // drafted by the system when stock hit its reorder point
  createdAt: string;
  expectedAt?: string;
  receivedAt?: string;
  by: string;
};

export type Notification = {
  id: string;
  at: string;
  orgId: string;
  roles?: Role[]; // empty/undefined = everyone at the org
  text: string;
  href: string;
  level: "info" | "action" | "warning";
  readBy: string[];
};

export type Db = {
  version: 1;
  rev: number;
  seededAt: string;
  orgs: Org[];
  users: User[];
  products: Product[];
  movements: Movement[];
  orders: Order[];
  purchaseOrders: PurchaseOrder[];
  notifications: Notification[];
  counters: { order: number; po: number; id: number };
};
