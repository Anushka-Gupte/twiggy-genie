import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  ChatRole,
  ChatToolInvocation,
  DietType,
  GroupOrderStatus,
  OrderStatus,
  SavedAddress,
  VegType,
} from '@twiggy/shared';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    name: text('name').notNull(),
    isEvalUser: boolean('is_eval_user').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('users_email_unique_idx').on(table.email)],
);

export const userProfiles = pgTable('user_profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  address: text('address').notNull(),
  city: text('city').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  diet: text('diet').$type<DietType>().notNull().default('veg'),
  allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
  budget: integer('budget').notNull().default(500),
  avatarUrl: text('avatar_url'),
  savedAddresses: jsonb('saved_addresses').$type<SavedAddress[]>().notNull().default([]),
  favouriteRestaurantIds: jsonb('favourite_restaurant_ids')
    .$type<string[]>()
    .notNull()
    .default([]),
  favouriteDishIds: jsonb('favourite_dish_ids').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(), // Preserve R001..R120 exactly
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    description: text('description').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: doublePrecision('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull(),
    priceBand: integer('price_band').notNull(),
  },
  (table) => [
    index('restaurants_city_open_rating_idx').on(table.city, table.isOpen, table.rating),
    index('restaurants_cuisine_idx').on(table.cuisine),
  ],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(), // Preserve D0001..D3000 exactly
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: text('veg_type').$type<VegType>().notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: doublePrecision('rating').notNull(),
  },
  (table) => [
    index('dishes_restaurant_price_idx').on(table.restaurantId, table.price),
    index('dishes_veg_jain_idx').on(table.vegType, table.jainFriendly),
  ],
);

export const carts = pgTable(
  'carts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id').references(() => restaurants.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('carts_user_id_unique_idx').on(table.userId)],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: text('id').primaryKey(),
    cartId: text('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('cart_items_cart_dish_unique_idx').on(table.cartId, table.dishId)],
);

export const orderConfirmations = pgTable(
  'order_confirmations',
  {
    id: text('id').primaryKey(), // confirmation_id
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    cartHash: text('cart_hash').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    subtotal: integer('subtotal').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    taxes: integer('taxes').notNull(),
    total: integer('total').notNull(),
    estimatedDeliveryMinutes: integer('estimated_delivery_minutes').notNull(),
    requiresHighValueConfirmation: boolean('requires_high_value_confirmation')
      .notNull()
      .default(false),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('order_confirmations_user_idx').on(table.userId, table.expiresAt)],
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    restaurantName: text('restaurant_name').notNull(),
    status: text('status').$type<OrderStatus>().notNull().default('PLACED'),
    subtotal: integer('subtotal').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    taxes: integer('taxes').notNull(),
    total: integer('total').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    estimatedDeliveryMinutes: integer('estimated_delivery_minutes').notNull(),
    nextTransitionAt: timestamp('next_transition_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('orders_user_created_idx').on(table.userId, table.createdAt),
    index('orders_status_transition_idx').on(table.status, table.nextTransitionAt),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').notNull(),
    dishName: text('dish_name').notNull(),
    vegType: text('veg_type').$type<VegType>().notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    unitPrice: integer('unit_price').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotal: integer('line_total').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)],
);

export const orderEvents = pgTable(
  'order_events',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').$type<OrderStatus>().notNull(),
    note: text('note').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('order_events_order_created_idx').on(table.orderId, table.createdAt)],
);

export const groupOrders = pgTable(
  'group_orders',
  {
    id: text('id').primaryKey(),
    shareCode: text('share_code').notNull(),
    title: text('title').notNull(),
    hostUserId: text('host_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hostName: text('host_name').notNull(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'restrict' }),
    status: text('status').$type<GroupOrderStatus>().notNull().default('OPEN'),
    deliveryAddress: text('delivery_address').notNull(),
    placedOrderId: text('placed_order_id').references(() => orders.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('group_orders_share_code_unique_idx').on(table.shareCode),
    index('group_orders_host_created_idx').on(table.hostUserId, table.createdAt),
  ],
);

export const groupOrderParticipants = pgTable(
  'group_order_participants',
  {
    id: text('id').primaryKey(),
    groupOrderId: text('group_order_id')
      .notNull()
      .references(() => groupOrders.id, { onDelete: 'cascade' }),
    participantToken: text('participant_token').notNull(),
    name: text('name').notNull(),
    diet: text('diet').$type<DietType>().notNull().default('veg'),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    isHost: boolean('is_host').notNull().default(false),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('group_participants_token_unique_idx').on(table.participantToken),
    index('group_participants_group_idx').on(table.groupOrderId),
  ],
);

export const groupOrderItems = pgTable(
  'group_order_items',
  {
    id: text('id').primaryKey(),
    groupOrderId: text('group_order_id')
      .notNull()
      .references(() => groupOrders.id, { onDelete: 'cascade' }),
    participantId: text('participant_id')
      .notNull()
      .references(() => groupOrderParticipants.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('group_items_unique_idx').on(
      table.groupOrderId,
      table.participantId,
      table.dishId,
    ),
    index('group_items_group_idx').on(table.groupOrderId),
  ],
);

export const chatSessions = pgTable(
  'chat_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New chat'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('chat_sessions_user_updated_idx').on(table.userId, table.updatedAt)],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => chatSessions.id, { onDelete: 'cascade' }),
    role: text('role').$type<ChatRole>().notNull(),
    content: text('content').notNull(),
    toolInvocations: jsonb('tool_invocations')
      .$type<ChatToolInvocation[]>()
      .notNull()
      .default([]),
    seq: integer('seq').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('chat_messages_session_seq_idx').on(table.sessionId, table.seq)],
);
