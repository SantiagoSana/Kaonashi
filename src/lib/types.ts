// KAONASHI PHYGITAL PLATFORM — DATA MODEL TYPES (§11, §5.1)

export type Locale = 'es' | 'en' | 'ja';
export type DisplayCurrency = 'COP' | 'USD' | 'EUR' | 'JPY';
export type AppEnv = 'development' | 'staging' | 'production';

// Staff Roles
export type StaffRole =
  | 'sysmaster'
  | 'kitchen_manager'
  | 'marketing_manager'
  | 'ops_subadmin'
  | 'reception'
  | 'customer';

// Branches
export interface Branch {
  id: string;
  restaurantId?: string;
  name: string;
  slug: string;
  address: string;
  timezone: string;
  country: string;
  currency: DisplayCurrency;
  taxRate: number; // e.g. 0.08 or 0.19 (for COP/Colombia)
  taxMode: 'inclusive' | 'exclusive';
  hours: string; // informative only: the live schedule is the Google Maps listing
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  mapsUrl?: string;
  geo?: { lat: number; lng: number };
  isPopUp: boolean;
  popUpWindow?: { from: string; to: string };
  attributionConsentMode: 'implied' | 'opt_in';
  createdAt: string;
  updatedAt: string;
}

// User & Auth
export interface StaffUser {
  id: string;
  username: string;
  email: string;
  name: string;
  role: StaffRole;
  branchIds: string[];
  passwordHash: string;
  salt: string;
  totpEnabled: boolean;
  totpSecret?: string;
  mfaRequired: boolean;
  googleLoginEnabled: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  emailNormalized: string;
  phoneNormalized?: string;
  name: string;
  authProviders: ('google' | 'email_code')[];
  googleSub?: string;
  locale: Locale;
  displayCurrency: DisplayCurrency;
  dietaryFilters?: string[];
  allergens?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  id: string;
  kind: 'customer' | 'staff';
  userId: string;
  role: StaffRole;
  branchIds?: string[];
  email: string;
  name: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  rotatedFrom?: string;
}

export interface LoginChallenge {
  id: string;
  emailNormalized: string;
  codeHash: string;
  expiresAt: string;
  attemptsLeft: number;
  resendsLeft: number;
  createdAt: string;
}

// FX Rates
export interface FxRate {
  base: DisplayCurrency;
  target: DisplayCurrency;
  rate: number;
  asOf: string;
  isPlaceholder?: boolean;
}

// Menu & Catalog
export type DishCategory =
  | 'starters'
  | 'sharing'
  | 'sushi'
  | 'ramen'
  | 'specials'
  | 'desserts'
  | 'drinks';

export type KitchenStation = 'sushi' | 'kitchen' | 'drinks' | 'expo';

export interface MenuModifier {
  id: string;
  name: string;
  priceMinor: number;
  group?: string; // id of a ModifierGroup
}

export interface ModifierGroup {
  id: string;
  label: { es: string; en: string; ja: string };
  min: number; // 0 = optional
  max: number;
  /** Dish this group was copied from in the panel. Groups of the printed menu do not have it and cannot be removed there. */
  copiedFrom?: string;
}

/** A choice made for a dish, as stored in the cart and in the order (a snapshot: the menu may change later). */
export interface ChosenOption {
  id: string;
  name: string;
  priceMinor: number;
  group?: string;
  groupLabel?: ModifierGroup['label'];
}

export type FondoFoto = 'claro' | 'oscuro';

/** Photo background of a dish; the photos we have today were all shot on a light backdrop. */
export const fondoFotoDe = (item: Pick<MenuItem, 'fondoFoto'>): FondoFoto => item.fondoFoto ?? 'claro';

export interface MenuItem {
  restaurantId?: string;
  id: string;
  slug: string;
  category: DishCategory;
  names: { es: string; en: string; ja: string; romaji?: string };
  descriptions: { es: string; en: string; ja: string };
  ingredients: string[];
  allergens: string[]; // crustaceans, soy, sesame, tree nuts, fish, egg, dairy, gluten
  dietary: string[]; // gluten-free, vegan, keto, pregnancy-friendly
  spiceLevel: number; // 0-3
  isRaw: boolean;
  isAlcohol: boolean;
  price: number; // minor units in branch currency
  cost: number;
  imageUrl?: string;
  /** Background the photo was shot on: 'claro' gets a warm frame, 'oscuro' floats unframed (docs/DISENO.md §8). Absent means 'claro'. */
  fondoFoto?: FondoFoto;
  art: { hue: number; motif: string };
  available: boolean;
  is86?: boolean;
  stock?: number;
  secret?: { tier?: number; phrase?: string };
  branchOverrides?: Record<string, { price?: number; available?: boolean }>;
  modifiers?: MenuModifier[];
  modifierGroups?: ModifierGroup[];
  serves?: number; // shared rituals: 1, 2 or 4 people
  ghibli?: { es: string; en: string; ja: string }; // the film or character behind the name
  pairings?: string[]; // IDs or names of paired drinks
  isNew?: boolean;
  sortOrder?: number; // position in the printed menu
  /** Response only: an ingredient ran out (computed from the counted stock, never stored). */
  soldOutToday?: boolean;
  soldOutModifiers?: string[];
}

// Inventory
export interface InventoryLot {
  lotId: string;
  receivedAt: string;
  qty: number;
  expiry: string;
}

export interface InventoryItem {
  restaurantId?: string;
  id: string;
  sku: string;
  name: string;
  /** g, kg, ml, L or u. Recipes and movements use this same unit. */
  unit: string;
  /** Can go below zero when sales outrun the last count: the next physical count corrects it. */
  onHand: number;
  /** Minimum stock: at or below it the item raises an alert. */
  parLevel: number;
  /** Average cost of one unit (COP), updated by each purchase. */
  unitCost: number;
  perishable: boolean;
  shelfLifeDays: number;
  supplier: string;
  lots: InventoryLot[];
  /**
   * Date of the first physical count. Until then the quantity is not trusted:
   * the item never marks dishes as sold out and raises no alerts.
   */
  countedAt?: string | null;
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RecipeLine {
  restaurantId?: string;
  id?: string;
  menuItemId: string;
  /** Only used when this option is chosen (for example the beef of a Kodama). Empty: every portion uses it. */
  modifierId?: string | null;
  sku: string;
  /** Per portion, in the inventory item's unit. */
  qty: number;
}

export type InventoryMovementKind = 'purchase' | 'waste' | 'count' | 'sale' | 'sale_reversal';
export const WASTE_REASONS = ['expired', 'damaged', 'prep_error', 'returned_dish', 'staff_meal', 'other'] as const;
export type WasteReason = (typeof WASTE_REASONS)[number];

/** One line of the inventory ledger: every change of stock leaves one (append-only). */
export interface InventoryMovement {
  restaurantId: string;
  id: string;
  itemId: string;
  sku: string;
  kind: InventoryMovementKind;
  /** Signed change of stock, in the item's unit. */
  qtyDelta: number;
  onHandAfter: number;
  /** Purchases: cost of one unit paid to the supplier. */
  unitCostMinor?: number;
  /** Money value of the change (negative for waste and sales). */
  valueMinor: number;
  supplier?: string;
  documentRef?: string;
  reason?: WasteReason;
  /** Counts: what was on the shelf. */
  countedQty?: number;
  note?: string;
  orderId?: string;
  /** Client key: the same form sent twice records once. */
  key?: string;
  createdBy: string;
  createdAt: string;
}

// BTL Marketing Entities (§5.1)
export type CampaignObjective = 'awareness' | 'lead_gen' | 'trial' | 'reactivation' | 'event';
export type CampaignStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'ended';

export interface Campaign {
  id: string;
  name: string;
  slug: string;
  objective: CampaignObjective;
  status: CampaignStatus;
  startDate: string;
  endDate: string;
  budgetMinor: number;
  branchIds: string[];
  languages: Locale[];
  landingPageId?: string;
  fallbackDestination: string; // default /menu
  targetKpis: {
    scans: number;
    leads: number;
    orders: number;
    roas: number;
  };
  targetCostPerOrder: number; // minor units
  floorCostPerOrder: number; // minor units
  createdAt: string;
  updatedAt: string;
}

export type TouchpointType =
  | 'flyer'
  | 'table_tent'
  | 'coaster'
  | 'takeaway_box'
  | 'receipt_insert'
  | 'popup_event'
  | 'street_team'
  | 'partner_venue'
  | 'window_sticker'
  | 'digital_screen';

export interface Touchpoint {
  id: string;
  campaignId: string;
  type: TouchpointType;
  label: string;
  location: string;
  unitsPrinted: number;
  unitCostMinor: number;
  branchId: string;
  impressionsEstimate?: number;
  unitsDistributed?: number;
  promoterId?: string;
  qrMode: 'shared' | 'unique_per_piece';
  tableNumber?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QrCode {
  id: string;
  shortCode: string; // 8 chars Crockford base32
  touchpointId: string;
  campaignId: string;
  destination: string; // internal path
  fallbackDestination?: string;
  signature: string; // HMAC-SHA256(secret, v1|shortCode|touchpointId)
  batchId?: string;
  pieceIndex?: number;
  utm: {
    source: string;
    medium: string;
    campaign: string;
    content: string;
  };
  validFrom: string;
  validTo: string;
  maxScans?: number;
  scansCount: number;
  status: 'active' | 'paused' | 'revoked';
  design: {
    fgColor: string;
    bgColor: string;
    hasLogo: boolean;
    dots: boolean;
  };
  tableNumber?: string;
  createdAt: string;
  updatedAt: string;
}

export type CouponType = 'percent' | 'fixed' | 'free_item' | 'bogo' | 'gift_with_purchase';

export interface Coupon {
  id: string;
  code: string;
  campaignId?: string;
  type: CouponType;
  value: number; // basis points for percent (1500 = 15%), minor units for fixed
  scopeItems?: string[];
  scopeCategories?: DishCategory[];
  minSubtotalMinor: number;
  perCustomerLimit: number;
  totalCap: number;
  redeemedCount: number;
  validFrom: string;
  validTo: string;
  channels: ('online' | 'in_person')[];
  orderTypes: ('dine_in' | 'takeaway' | 'delivery')[];
  stackable: boolean;
  stacksWithLoyalty: boolean;
  freeItemId?: string;
  giftItemId?: string;
  firstOrderOnly: boolean;
  requiresLead: boolean;
  status: 'active' | 'paused' | 'expired';
}

export interface IssuedCode {
  id: string;
  code: string;
  couponId: string;
  qrId?: string;
  leadId?: string;
  status: 'unused' | 'claimed' | 'redeemed' | 'void';
  redeemedAt?: string;
}

export interface CouponClaim {
  id: string;
  couponId: string;
  issuedCodeId?: string;
  walletId: string;
  sessionId: string;
  customerId?: string;
  leadId?: string;
  emailNormalized?: string;
  phoneNormalized?: string;
  attribution: AttributionSnapshot;
  status: 'claimed' | 'redeemed' | 'expired' | 'void';
  claimedAt: string;
  expiresAt: string;
}

export interface CouponRedemption {
  id: string;
  couponId: string;
  claimId?: string;
  orderId?: string;
  channel: 'online' | 'in_person';
  discountMinor: number;
  billAmountMinor?: number;
  posRef?: string;
  staffId?: string;
  redeemedAt: string;
}

export interface Lead {
  id: string;
  campaignId: string;
  qrId?: string;
  name?: string;
  emailNormalized?: string;
  phoneNormalized?: string;
  language: Locale;
  couponClaimId?: string;
  issuedCodeId?: string;
  consent: {
    marketing: boolean;
    privacyVersion: string;
    timestamp: string;
    ipHash: string;
  };
  attribution: AttributionSnapshot;
  status: 'new' | 'coupon_issued' | 'converted' | 'unsubscribed';
  unsubscribedAt?: string;
  erasedAt?: string;
  createdAt: string;
}

export interface ScanEvent {
  id: string;
  qrId: string;
  campaignId: string;
  touchpointId: string;
  timestamp: string;
  sessionId: string;
  ipHash: string;
  deviceClass: 'mobile' | 'desktop' | 'tablet' | 'unknown';
  os: string;
  language: string;
  isUnique: boolean;
  outcome: 'ok' | 'expired' | 'revoked' | 'invalid_signature' | 'rate_limited';
  isDemo?: boolean;
}

export type FunnelEventType =
  | 'scan'
  | 'landing_view'
  | 'engaged'
  | 'cta_click'
  | 'lead_captured'
  | 'coupon_claimed'
  | 'menu_view'
  | 'add_to_cart'
  | 'checkout_started'
  | 'order_completed'
  | 'reservation_completed'
  | 'reorder';

export interface FunnelEvent {
  id: string;
  eventId: string; // UUID idempotency
  sessionId: string;
  type: FunnelEventType;
  campaignId?: string;
  touchpointId?: string;
  orderId?: string;
  valueMinor?: number;
  timestamp: string;
  source: 'client' | 'server';
  isPreview?: boolean;
  isBot?: boolean;
  isDemo?: boolean;
}

export interface AttributionTouch {
  campaignId: string;
  touchpointId: string;
  qrId: string;
  promoterId?: string;
  couponId?: string;
  at: string;
}

export interface AttributionSnapshot {
  first: AttributionTouch | null;
  last: AttributionTouch | null;
  model: 'first_touch' | 'last_touch';
  windowDays: number;
  matchedBy: 'cookie' | 'coupon' | 'lead' | 'none';
  touchAgeHours: number;
}

export interface DistributionLog {
  id: string;
  touchpointId: string;
  date: string;
  quantity: number;
  promoterId?: string;
  note?: string;
  enteredBy: string;
  createdAt: string;
}

export interface CostEntry {
  id: string;
  campaignId: string;
  touchpointId?: string;
  kind: 'print' | 'promoter_fee' | 'venue_fee' | 'media' | 'other';
  amountMinor: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface StatsDaily {
  id: string; // branchId_campaignId_touchpointId_date
  branchId: string;
  campaignId: string;
  touchpointId: string;
  date: string;
  scans: number;
  uniqueScans: number;
  landingViews: number;
  engaged: number;
  leads: number;
  claims: number;
  addToCart: number;
  checkoutStarted: number;
  orders: number;
  revenueMinor: number;
  discountCostMinor: number;
}

export interface Promoter {
  id: string;
  name: string;
  refCode: string;
  assignedTouchpoints: string[];
  commissionBps: number; // e.g. 500 = 5%
  createdAt: string;
}

export interface OmikujiPrize {
  id: string;
  label: { es: string; en: string; ja: string };
  fortune: '大吉' | '中吉' | '小吉' | '吉' | '末吉';
  poem: { es: string; en: string; ja: string };
  couponCode: string;
  weight: number; // percentage, must sum to 100
  stock: number;
}

export interface OmikujiPlay {
  id: string;
  sessionId: string;
  prizeId: string;
  timestamp: string;
}

// Landing Page Content (§5.6)
export interface LandingPageContent {
  id: string;
  campaignId: string;
  headlineVariants: {
    id: 'A' | 'B';
    headline: { es: string; en: string; ja: string };
    subhead: { es: string; en: string; ja: string };
  }[];
  heroImage?: string;
  ctaText: { es: string; en: string; ja: string };
  offerTitle: { es: string; en: string; ja: string };
  steps: {
    title: { es: string; en: string; ja: string };
    desc: { es: string; en: string; ja: string };
  }[];
  highlightDishIds: string[];
  quotes: { author: string; text: { es: string; en: string; ja: string } }[];
  faq: { q: { es: string; en: string; ja: string }; a: { es: string; en: string; ja: string } }[];
  isPublished: boolean;
}

// Order & KDS Entities (§8.1, §8.2)
export type OrderStatus =
  /** Paid online: waits for the gateway's verified event before it reaches the kitchen. */
  | 'awaiting_payment'
  | 'pending_confirmation'
  | 'received'
  | 'preparing'
  | 'quality_check'
  | 'out_for_delivery'
  | 'ready_for_pickup'
  | 'served'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'refunded';

export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
/** One order queue for every channel: the kitchen sees a single line. */
export type OrderChannel = 'web' | 'local' | 'whatsapp' | 'telefono';
/**
 * cash / card (card terminal, +4 %) / qr (Nequi, Daviplata, Bre-B) / transfer: confirmed by staff.
 * 'stripe' and 'pay_at_venue' remain only in demo history and the demo verification scripts.
 */
export type PaymentMethod = 'cash' | 'card' | 'qr' | 'transfer' | 'online' | 'stripe' | 'pay_at_venue' | 'at_till' | 'mixed';
/** How money actually comes in. 'card' and 'online' (payment gateway) carry the 4 % adjustment. */
export type TenderMethod = 'cash' | 'card' | 'qr' | 'transfer' | 'online';
export const TENDER_METHODS: TenderMethod[] = ['cash', 'card', 'qr', 'transfer', 'online'];
/** Tenders a cashier records directly; 'online' only comes from a verified gateway event. */
export const TILL_METHODS: Exclude<TenderMethod, 'online'>[] = ['cash', 'card', 'qr', 'transfer'];

/** Delivery under the "Tiempos humanos" policy. Coordinates are never stored, only the distance. */
export interface DeliveryInfo {
  mode: 'own' | 'uber';
  distanceM: number;
  /** 'customer' = computed from the location the customer shared; 'staff' = typed by staff for a phone/WhatsApp order. */
  distanceSource: 'customer' | 'staff';
  feeMinor: number;
  point: 'main_entrance';
  policyVersion: string;
  /** 'checkbox' = accepted on the web; 'informed_by_staff' = told by phone or WhatsApp. */
  policyAcceptance: 'checkbox' | 'informed_by_staff';
  policyAcceptedAt: string;
  waitMinutes: number;
  /** The three notices: kitchen, left the restaurant, courier at the door. */
  notices: { stage: 'kitchen' | 'left' | 'arrived'; at: string; by: string; whatsappAt?: string }[];
  arrivedAt?: string;
  attempt: number;
  contactAttempts: { at: string; kind: 'message' | 'call'; by: string; note?: string }[];
  extraChargeMinor: number;
  outcome?: {
    kind: 'delivered' | 'delivered_late' | 'no_response';
    at: string;
    by: string;
    reason?: string;
    resolution?: 'resend_paid' | 'pickup_refund_fee' | 'refund_50';
    refundMinor?: number;
  };
}

/** Per-restaurant operating settings, edited from the panel. Operational values only, nothing legal. */
export interface RestaurantSettings {
  id: string; // = restaurantId
  restaurantId: string;
  kitchenOpen: boolean;
  kitchenNote?: string;
  origin: { lat: number; lng: number };
  nearRadiusM: number;
  nearFeeMinor: number;
  waitMinutes: number;
  maxDistanceM: number | null;
  deliveryPolicyVersion: string;
  /** Menu prices are final: 0 until the accountant says otherwise. */
  taxRate: number;
  /** Electronic document issued when a sale is charged without a buyer id. The accountant decides. */
  defaultInvoiceDocument?: 'pos_electronico' | 'factura_electronica';
  /** Blocks of the day ("turnos") for the panel. Empty: the defaults in lib/panel.ts. */
  dayparts?: { id: string; label: string; start: string; end: string }[];
  updatedAt: string;
  updatedBy: string;
}

// ---------------------------------------------------------------- Till (POS), payments and invoicing

/** A till shift: opened with a cash float, closed with a count per payment method. */
export interface CashSession {
  id: string;
  restaurantId: string;
  branchId: string;
  status: 'open' | 'closed';
  openedBy: string;
  openedAt: string;
  openingFloatMinor: number;
  closedBy?: string;
  closedAt?: string;
  /** What the cashier counted, per method. */
  countedMinor?: Record<TenderMethod, number>;
  /** What the system expected, per method (computed on the server when closing). */
  expectedMinor?: Record<TenderMethod, number>;
  /** counted − expected. Negative = missing. */
  differenceMinor?: Record<TenderMethod, number>;
  closingNote?: string;
}

/** Cash put into or taken out of the drawer outside a sale (change, small purchases). */
export interface CashMovement {
  id: string;
  restaurantId: string;
  sessionId: string;
  kind: 'in' | 'out';
  amountMinor: number;
  reason: string;
  by: string;
  at: string;
}

/** One tender of a charge. A split or mixed bill has several. Refunds are negative. */
export interface Payment {
  id: string;
  restaurantId: string;
  orderId: string;
  chargeId: string;
  sessionId?: string;
  method: TenderMethod;
  /** Part of the order's base amount (menu, delivery, discounts) this tender covers. */
  amountMinor: number;
  /** 4 % card adjustment on amountMinor. */
  surchargeMinor: number;
  tipMinor: number;
  /** Cash handed over and change given back. */
  receivedMinor?: number;
  changeMinor?: number;
  reference?: string;
  /** Who pays this part ("Persona 2", "Ana"). */
  label?: string;
  kind: 'charge' | 'refund';
  invoiceId?: string;
  /** Online payments: the gateway intent and transaction behind this tender. */
  intentId?: string;
  gatewayTransactionId?: string;
  /** Refunds: the charge tender being returned. */
  refundOf?: string;
  createdBy: string;
  createdAt: string;
}

export type InvoiceDocumentKind = 'pos_electronico' | 'factura_electronica' | 'nota_credito';
export type InvoiceStatus = 'pending' | 'sent' | 'accepted' | 'rejected';

export interface InvoiceLine {
  description: string;
  qty: number;
  unitPriceMinor: number;
  totalMinor: number;
}

/** An electronic document requested from the provider. The provider signs, validates and transmits it. */
export interface InvoiceDocument {
  id: string;
  restaurantId: string;
  orderId: string;
  orderNumber: string;
  chargeId?: string;
  kind: InvoiceDocumentKind;
  provider: string;
  status: InvoiceStatus;
  /** Sent to the provider so a retry never creates a second document. */
  idempotencyKey: string;
  lines: InvoiceLine[];
  totalMinor: number;
  /** Buyer, only when someone asks for an invoice in their name. */
  buyer?: { docType: 'CC' | 'CE' | 'NIT' | 'PP'; docNumber: string; name: string; email?: string };
  /** For credit notes: the document being corrected. */
  relatedInvoiceId?: string;
  reason?: string;
  providerId?: string;
  number?: string;
  receiptUrl?: string;
  rejectReason?: string | null;
  attempts: number;
  lastAttemptAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  priceMinor: number;
  qty: number;
  discountMinor: number;
  selectedModifiers?: ChosenOption[];
  specialInstructions?: string;
  isGift?: boolean;
  station: KitchenStation;
}

export interface StationTicket {
  id: string;
  orderId: string;
  station: KitchenStation;
  status: 'pending' | 'started' | 'ready';
  startedAt?: string;
  readyAt?: string;
  bumpedAt?: string;
}

export interface Order {
  id: string;
  restaurantId?: string;
  channel?: OrderChannel;
  /** Staff user who typed a manual order (WhatsApp, phone, counter). */
  createdBy?: string;
  orderNumber: string;
  token: string; // unguessable security token for tracking
  branchId: string;
  customerId?: string;
  source: 'online' | 'in_person';
  type: OrderType;
  tableNumber?: string;
  tableSource: 'signed_qr' | 'manual' | 'staff' | 'none';
  guestInfo: {
    name: string;
    phone: string;
    email: string;
    address?: string;
    deliveryInstructions?: string;
    pickupSlot?: string;
  };
  items: OrderItem[];
  /** What the customer asks of the kitchen («sin cebolla», an allergy). */
  customerNote?: string;
  subtotalMinor: number;
  discountMinor: number;
  appliedCouponCode?: string;
  deliveryFeeMinor: number;
  serviceChargeMinor: number;
  taxMinor: number;
  tipMinor: number;
  totalMinor: number;
  currencyCharged: DisplayCurrency;
  pointsEarned: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentConfirmedBy?: string;
  paymentConfirmedAt?: string;
  paymentReference?: string;
  delivery?: DeliveryInfo;
  attribution: AttributionSnapshot;
  statusHistory: { status: OrderStatus; timestamp: string; note?: string }[];
  stationTickets: StationTicket[];
  createdAt: string;
  updatedAt: string;
  estimatedDeliveryEta?: string;
  deliveryPin?: string;
  /** Online payment: the status the order takes once the gateway confirms it. */
  releaseStatus?: OrderStatus;
  /** Money received that could not be applied (paid twice, or after a cancellation): owed back. */
  overpaidMinor?: number;
}

// Reservations (§6.5)
export type ReservationArea = 'main_room';
export type ReservationStatus = 'held' | 'confirmed' | 'seated' | 'completed' | 'cancelled' | 'no_show';

export interface Reservation {
  id: string;
  restaurantId?: string;
  token: string;
  branchId: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // HH:MM from the staff screen; approximate free text (max 40) from the web
  partySize: number;
  area: ReservationArea;
  tableId: string;
  seatNumbers?: number[];
  guestInfo: {
    name: string;
    email: string;
    phone: string;
    specialRequests?: string;
  };
  depositAmountMinor: number;
  depositStatus: 'paid' | 'waived' | 'refunded' | 'forfeited';
  status: ReservationStatus;
  holdExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

// Loyalty (§6.6)
export type LoyaltyTier = 'kodama' | 'susuwatari' | 'totoro';

export interface LoyaltyAccount {
  id: string;
  customerId: string;
  pointsBalance: number;
  rolling12mPoints: number;
  tier: LoyaltyTier;
  referralCode: string;
  joinedAt: string;
  updatedAt: string;
}

export interface LoyaltyLedgerEntry {
  id: string;
  accountId: string;
  points: number;
  reason: 'order' | 'welcome' | 'referral' | 'birthday' | 'redemption';
  orderId?: string;
  createdAt: string;
}

// Audit Log (§10.7)
export interface AuditEntry {
  id: string;
  seq: number;
  timestamp: string;
  actor: string;
  role: StaffRole;
  action: string;
  resource: string;
  outcome: 'success' | 'failure' | 'denied';
  ipHash: string;
  details?: Record<string, unknown>;
  before?: unknown;
  after?: unknown;
  prevHash: string;
  hash: string;
}

// ---------------------------------------------------------------- Payment gateway (Wompi)

export type IntentStatus = 'created' | 'pending' | 'approved' | 'declined' | 'voided' | 'error' | 'expired';

/** One attempt to collect money through the gateway. The order is charged only from a verified event. */
export interface PaymentIntent {
  id: string;
  restaurantId: string;
  orderId: string;
  provider: string;
  environment: string;
  /** Sent to the gateway; unique per attempt. */
  reference: string;
  baseMinor: number;
  surchargeMinor: number;
  /** What the customer pays: base + adjustment. */
  amountMinor: number;
  channel: 'web' | 'till';
  sessionId?: string;
  label?: string;
  status: IntentStatus;
  transactionId?: string;
  methodType?: string;
  /** Set when an approved payment could not be applied to the order (see Order.overpaidMinor). */
  unapplied?: boolean;
  events: { at: string; status: string; transactionId: string; source: 'webhook' | 'simulated' }[];
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

/** A refund requested from the gateway. Recorded before the call so a retry never refunds twice. */
export interface GatewayRefund {
  id: string;
  restaurantId: string;
  orderId: string;
  paymentId: string;
  transactionId: string;
  amountMinor: number;
  reason: string;
  status: 'requested' | 'approved' | 'pending' | 'declined' | 'error';
  providerRefundId?: string;
  message?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------- Staff, shifts and attendance (phase 5)

export const CONTRACT_TYPES = ['indefinite', 'fixed_term', 'work_or_labor', 'apprenticeship', 'service_contract', 'informal'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

/** What everyone with access to the staff screens sees. The sensitive part is encrypted (see EmployeeSensitive). */
export interface Employee {
  restaurantId: string;
  id: string;
  /** As it shows on the schedule and at the clock. */
  name: string;
  position: string;
  contractType: ContractType;
  startDate: string;
  endDate?: string | null;
  active: boolean;
  pinHash?: string | null;
  pinSalt?: string | null;
  /** sha256 of the personal code the employee uses with their PIN to see their payslips (phase 6). */
  portalCodeHash?: string | null;
  /** AES-256-GCM ciphertext of EmployeeSensitive. Only the admin role can read it. */
  sensitive?: string | null;
  /** Last four digits, for screens (Ley 1581: never the full number). */
  docLast4?: string | null;
  accountLast4?: string | null;
  erasedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeSensitive {
  docType?: 'CC' | 'CE' | 'PPT' | 'PP' | 'TI';
  docNumber?: string;
  payKind?: 'monthly' | 'hourly';
  salaryMinor?: number;
  hourlyMinor?: number;
  eps?: string;
  pensionFund?: string;
  arl?: string;
  arlRiskLevel?: 1 | 2 | 3 | 4 | 5;
  ccf?: string;
  bank?: string;
  accountType?: 'savings' | 'checking' | 'nequi' | 'daviplata';
  accountNumber?: string;
  phone?: string;
  emergencyContact?: string;
}

export interface Shift {
  restaurantId: string;
  id: string;
  employeeId: string;
  /** Local date the shift starts (America/Bogota). */
  date: string;
  /** HH:MM; an end at or before the start means the shift crosses midnight. */
  start: string;
  end: string;
  minutes: number;
  note?: string;
  status: 'scheduled' | 'cancelled';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShiftSwap {
  restaurantId: string;
  id: string;
  shiftId: string;
  fromEmployeeId: string;
  toEmployeeId: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  /** Staff user, or "kiosk" when both colleagues confirmed with their PIN. */
  requestedBy: string;
  decidedBy?: string;
  decisionNote?: string;
  decidedAt?: string;
  createdAt: string;
}

export interface TimeCorrection {
  at: string;
  by: string;
  reason: string;
  before: { clockIn: string | null; clockOut: string | null; voided: boolean };
  after: { clockIn: string | null; clockOut: string | null; voided: boolean };
}

export interface TimeEntry {
  restaurantId: string;
  id: string;
  employeeId: string;
  clockIn: string;
  clockOut: string | null;
  source: 'kiosk' | 'qr' | 'manual';
  kioskId?: string;
  voided?: boolean;
  corrections: TimeCorrection[];
  createdAt: string;
  updatedAt: string;
}

/** A device at the restaurant where staff clock in (a tablet or the till computer). */
export interface Kiosk {
  restaurantId: string;
  id: string;
  name: string;
  tokenHash: string;
  createdBy: string;
  createdAt: string;
  revokedAt?: string | null;
}

/** Labor rules in force from a date. Nothing legal is written in the code: every value lives here. */
export interface LaborValues {
  /** Ordinary hours per week before overtime (Ley 2101 de 2021). */
  maxWeeklyHours: number;
  /** Ordinary hours per day before overtime. */
  maxDailyHours: number;
  /** HH:MM local time when night work starts and ends. */
  nightStart: string;
  nightEnd: string;
  nightSurchargePct: number;
  sundayHolidaySurchargePct: number;
  overtimeDayPct: number;
  overtimeNightPct: number;
}

export interface LaborParameters {
  restaurantId: string;
  id: string;
  validFrom: string;
  values: LaborValues;
  /** Where the values come from (law, decree), so the accountant can check them. */
  source: string;
  createdBy: string;
  createdAt: string;
}

export interface Holiday {
  restaurantId: string;
  id: string;
  date: string;
  name: string;
  source: 'law' | 'manual';
  createdAt: string;
}

// ---------------------------------------------------------------- Phase 6: payroll (prenómina)
export type PayrollPeriodStatus = 'open' | 'prenomina' | 'approved' | 'paid' | 'transmitted';

export interface PayrollParameterSet {
  restaurantId: string;
  id: string;
  validFrom: string;
  values: import('./payroll').PayrollValues;
  source: string;
  createdBy: string;
  createdAt: string;
}

export interface PayrollPeriod {
  restaurantId: string;
  id: string;
  kind: 'biweekly' | 'monthly';
  start: string;
  end: string;
  status: PayrollPeriodStatus;
  /** Novelties or excused absences changed after the last calculation: it must be recalculated before approval. */
  dirty: boolean;
  results: import('./payroll').PayResult[];
  /** Exactly the values each calculation used, so it can be explained later. */
  paramsUsed: { payroll: { id: string; validFrom: string; values: import('./payroll').PayrollValues; source: string } | null; labor: { id: string; validFrom: string; values: LaborValues }[] } | null;
  calculatedAt: string | null;
  calculatedBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  payment: { date: string; method: PayrollPaymentMethod; reference: string; by: string; at: string } | null;
  provider: { name: string; externalId: string | null; status: string; at: string; rejectReason?: string; adjustments: { at: string; externalId: string | null; status: string; reason: string }[] } | null;
  /** A transmitted period reopened for an adjustment note. */
  adjusting: boolean;
  excusedShiftIds: string[];
  history: { at: string; by: string; from: PayrollPeriodStatus; to: PayrollPeriodStatus; reason?: string }[];
  /** Parallel run: the accountant's figures per person and line, and the explanation of each difference. */
  parallel: Record<string, Record<string, number>>;
  parallelNotes: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export type PayrollNoveltyDoc = import('./payroll').Novelty & {
  restaurantId: string;
  periodId: string;
  createdBy: string;
  createdAt: string;
};

export interface PayrollSettings {
  restaurantId: string;
  id: string;
  /** parallel: the accountant's method is still the official one; official: this payroll is. */
  mode: 'parallel' | 'official';
  officialSince: string | null;
  updatedAt: string;
}

export interface TerminationDraft {
  restaurantId: string;
  id: string;
  employeeId: string;
  input: Omit<import('./payroll').TerminationInput, 'employee' | 'pay'>;
  result: import('./payroll').TerminationResult;
  paramsUsed: { id: string; validFrom: string } | null;
  createdBy: string;
  createdAt: string;
}

/** How a pay period was paid. "mixed" = each person by their own method (Nequi or cash, from the staff file). */
export const PAYMENT_METHODS = ['mixed', 'nequi', 'cash', 'transfer', 'other'] as const;
export type PayrollPaymentMethod = (typeof PAYMENT_METHODS)[number];
