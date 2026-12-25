export type Role = 'owner' | 'tech' | 'sales'
export type Warranty = 'none' | 'warranty' | 'insurance'
export type TicketStatus = 'intake' | 'diagnosis' | 'in_repair' | 'invoiced'
export type OrderStatus = 'quote_requested' | 'submitted' | 'approved' | 'rejected' | 'invoiced'
// 'hold': a part on it has no QuickBooks item yet, so it can't go there (set by the database)
export type QboStatus = 'draft' | 'hold' | 'exported' | 'sent'

export const STAGES: { key: TicketStatus; label: string }[] = [
  { key: 'intake', label: 'Intake' },
  { key: 'diagnosis', label: 'Diagnosis / Quote' },
  { key: 'in_repair', label: 'In Repair' },
  { key: 'invoiced', label: 'Invoiced' },
]

export interface Profile {
  id: string
  name: string
  email: string
  role: Role
  must_change_password: boolean
  created_at: string
}

export type FeedbackStatus = 'open' | 'resolved'

export interface Feedback {
  id: number
  reported_by: string
  message: string
  expected: string | null
  page_path: string | null
  status: FeedbackStatus
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
  reporter_seen: boolean
}

export interface TodoList {
  id: true
  text: string
  updated_at: string
  updated_by: string | null
}

export interface TodoDoneEntry {
  id: number
  text: string
  created_by: string
  created_at: string
}

export interface DealerUser {
  id: string
  dealer_id: number
  name: string
  email: string
  created_at: string
}

export interface ShopSettings {
  id: true
  shop_name: string
  address: string
  labor_rate: number
  tax_rate: number
  low_stock_threshold: number
  notify_emails: string[]
}

export interface Customer {
  id: number
  name: string
  contact: string | null
  phone: string | null
  email: string | null
  parts_markup_pct: number | null
  labor_rate: number | null
  tax_exempt: boolean
  company: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  ship_address: string | null
  ship_city: string | null
  ship_state: string | null
  ship_zip: string | null
  created_at: string
}

export interface Part {
  sku: string
  name: string
  category: string | null
  fits: string[]
  qty_on_hand: number
  cost: number | null // owner-only, via parts_view
  price: number
  created_at: string
  updated_at: string
  qbo_item_name: string | null
  qbo_item_id: string | null
  is_active: boolean
  qbo_qty_on_hand: number | null
  qbo_qty_synced_at: string | null
  pn_needs_review: boolean
  pn_review_note: string | null
}

export interface PartView extends Part {
  margin: number | null
}

export type InventoryCountStatus = 'open' | 'completed' | 'applied' | 'cancelled'

export interface InventoryCount {
  id: number
  started_at: string
  started_by: string | null
  completed_at: string | null
  applied_at: string | null
  cancelled_at: string | null
  status: InventoryCountStatus
}

export interface InventoryCountLine {
  id: number
  count_id: number
  sku: string
  system_qty: number
  qbo_qty: number | null
  counted_qty: number
  counted_at: string
  counted_by: string | null
  /** Nobody counted it, so finishing the count filled in a zero. */
  auto_zero: boolean
}

export interface Bundle {
  id: number
  sku: string
  name: string
  created_at: string
}

export interface BundleLine {
  bundle_id: number
  sku: string
  qty: number
}

export interface BundleComponent {
  sku: string
  name: string
  qty: number
  price: number
}

export interface BundlePricing {
  bundle_id: number
  sku: string
  name: string
  retail_total: number
  buildable: number
  components: BundleComponent[]
}

export interface TrailerPart {
  sku: string
  name: string
  qty: number
}

export interface TrailerModel {
  id: number
  sku: string
  name: string
  qty_on_hand: number
  description: string
  extra_cost: number | null // managers only
  labor_cost: number | null // managers only
  lines: TrailerPart[]
}

export interface TrailerBuild {
  id: number
  sku: string
  name: string
  vin: string | null
  notes: string | null
  built_at: string
  undone_at: string | null
  built_by_name: string | null
  lines: TrailerPart[]
  unit_cost: number | null // managers only
}

export interface Ticket {
  id: string
  customer_id: number | null
  make: string | null
  model: string | null
  nickname: string | null
  serial: string | null
  battery_serials: string[] | null
  charger_serials: string[] | null
  issue: string | null
  tech_id: string | null
  warranty: Warranty
  claim: string | null
  deleted_at: string | null
  status: TicketStatus
  opened_at: string
  notes: string | null
}

export interface TimeEntry {
  id: number
  ticket_id: string
  tech_id: string
  description: string
  started_at: string
  stopped_at: string | null
  cancelled: boolean
}

export interface LaborLine {
  id: number
  ticket_id: string
  description: string
  hours: number
  rate: number
  created_at: string
}

export interface PartLine {
  id: number
  ticket_id: string
  sku: string | null
  name: string
  qty: number
  price: number
  bundle_id: number | null
  kit: BundleComponent[] | null
  created_at: string
}

export interface Dealer {
  id: number
  name: string
  contact: string | null
  phone: string | null
  email: string | null
  discount_pct: number
  terms: string
  balance: number
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  created_at: string
}

export interface Order {
  id: number
  dealer_id: number
  po: string | null
  ship_address: string | null
  ship_method: string | null
  is_quote: boolean
  status: OrderStatus
  created_at: string
}

export interface OrderLine {
  id: number
  order_id: number
  sku: string | null
  bundle_id: number | null
  name: string
  qty: number
  price: number
  retail: number
  kit: BundleComponent[] | null
}

export interface Invoice {
  id: string
  ticket_id: string | null
  order_id: number | null
  customer_id: number | null
  date: string
  due_date: string | null
  qbo_status: QboStatus
  terms: string
  rep: string | null
  tax_exempt: boolean
  tax_rate: number
  subtotal: number
  tax_amount: number
  total: number
  qbo_invoice_id: string | null
  qbo_link: string | null
  voided_at: string | null
  created_at: string
}

export type PurchaseOrderStatus = 'ordered' | 'partial' | 'received' | 'cancelled'

export interface PurchaseOrder {
  id: number
  vendor: string
  status: PurchaseOrderStatus
  notes: string | null
  created_by: string | null
  created_at: string
  received_at: string | null
  ordered_date: string
  expected_date: string | null
  supplier_ref: string | null
}

export type PurchaseOrderChargeKind = 'freight' | 'duty' | 'customs' | 'other'

/** Freight, tariffs and customs on a PO — spread into the items' cost when they're received. Owner/sales only. */
export interface PurchaseOrderCharge {
  id: number
  po_id: number
  kind: PurchaseOrderChargeKind
  description: string | null
  amount: number
  billed: boolean
  bill_ref: string | null
}

export interface PurchaseOrderLine {
  id: number
  po_id: number
  sku: string
  description: string
  qty_ordered: number
  qty_received: number
  qty_closed: number
  closed_reason: string | null
  cost: number | null // null for techs
}

/** Parts someone in the shop asked for, before the owner or sales places the order. No costs. */
export interface PurchaseRequest {
  id: number
  vendor_id: number | null
  notes: string | null
  lines: { sku: string; name: string; qty: number }[]
  status: 'open' | 'placed' | 'closed'
  created_by: string
  created_at: string
  po_id: number | null
}

export type ReceivingIssueKind = 'short' | 'damaged' | 'wrong_part' | 'extra' | 'other'
export interface PoReceipt { id: number; po_id: number; po_line_id: number; sku: string; qty: number; received_by: string | null; received_at: string }
export interface PoReceivingIssue {
  id: number; po_id: number; po_line_id: number | null; kind: ReceivingIssueKind; qty: number | null; note: string | null
  reported_by: string | null; reported_at: string; status: 'open' | 'resolved'; resolution: string | null; resolved_at: string | null
}
export interface ReceivingTodo { kind: 'late' | 'probably_here' | 'problem'; po_id: number; vendor: string; sku: string | null; description: string | null; qty: number | null; since: string | null; detail: string }

export interface InvoiceLine {
  id: number
  invoice_id: string
  kind: 'labor' | 'part' | 'bundle' | 'other'
  description: string
  qty: number
  unit_price: number
  amount: number
  kit: BundleComponent[] | null
  sku: string | null
}

// ---- quotes (0058_quotes.sql)
export type QuoteKind = 'sale' | 'repair'
export type QuoteStatus = 'draft' | 'sent' | 'approved' | 'declined'
export interface Quote {
  id: string
  kind: QuoteKind
  is_template: boolean
  title: string
  customer_id: number | null
  ticket_id: string | null
  status: QuoteStatus
  date: string
  valid_until: string | null
  prepared_by: string | null
  notes: string | null
  show_financing: boolean
  down_pct: number | null
  tax_exempt: boolean
  invoice_id: string | null
  approved_at: string | null
  created_at: string
}
export interface QuoteLine {
  id: number
  quote_id: string
  sort: number
  section: string | null
  kind: 'part' | 'labor' | 'other'
  sku: string | null
  description: string
  details: string | null
  qty: number
  unit_price: number
  electrical: number // already inside unit_price
  income_account_id: number | null
  image: string | null
}
export interface QuoteSettings {
  default_valid_days: number
  down_pct: number
  included_text: string
  terms_text: string
  contact_line: string
}
