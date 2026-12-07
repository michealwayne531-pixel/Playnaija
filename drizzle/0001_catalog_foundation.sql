CREATE TABLE `apk_files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productVersionId` int NOT NULL,
	`storageKey` varchar(700) NOT NULL,
	`originalFileName` varchar(255),
	`sha256` varchar(64) NOT NULL,
	`sizeBytes` bigint unsigned NOT NULL,
	`packageName` varchar(255),
	`signingCertificateSha256` varchar(64),
	`scanStatus` enum('pending','clean','rejected','failed') NOT NULL DEFAULT 'pending',
	`status` enum('quarantined','available','withdrawn') NOT NULL DEFAULT 'quarantined',
	`uploadedAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `apk_files_id` PRIMARY KEY(`id`),
	CONSTRAINT `apk_files_storage_key_uq` UNIQUE(`storageKey`)
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorUserId` int,
	`action` varchar(120) NOT NULL,
	`entityType` varchar(80) NOT NULL,
	`entityId` varchar(100),
	`metadata` json,
	`ipAddress` varchar(45),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cart_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`cartId` int NOT NULL,
	`productId` int NOT NULL,
	`quantity` int unsigned NOT NULL DEFAULT 1,
	`addedAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `cart_items_id` PRIMARY KEY(`id`),
	CONSTRAINT `cart_items_cart_product_uq` UNIQUE(`cartId`,`productId`)
);
--> statement-breakpoint
CREATE TABLE `carts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`status` enum('active','converted','abandoned') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `carts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`slug` varchar(140) NOT NULL,
	`description` text,
	`sortOrder` int NOT NULL DEFAULT 0,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `categories_id` PRIMARY KEY(`id`),
	CONSTRAINT `categories_slug_uq` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `downloads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`orderItemId` int NOT NULL,
	`apkFileId` int NOT NULL,
	`status` enum('requested','ready','completed','failed','revoked') NOT NULL DEFAULT 'requested',
	`expiresAt` timestamp,
	`downloadedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `downloads_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int,
	`eventType` varchar(80) NOT NULL,
	`title` varchar(255) NOT NULL,
	`body` text,
	`payload` json,
	`idempotencyKey` varchar(180),
	`status` enum('pending','sent','failed','read') NOT NULL DEFAULT 'pending',
	`sentAt` timestamp,
	`readAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notifications_id` PRIMARY KEY(`id`),
	CONSTRAINT `notifications_idempotency_key_uq` UNIQUE(`idempotencyKey`)
);
--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`productId` int NOT NULL,
	`productTitle` varchar(255) NOT NULL,
	`productSlug` varchar(280) NOT NULL,
	`version` varchar(64),
	`unitPriceKobo` int unsigned NOT NULL,
	`quantity` int unsigned NOT NULL DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `order_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderNumber` varchar(80) NOT NULL,
	`userId` int NOT NULL,
	`status` enum('pending','paid','cancelled','refunded','under_review') NOT NULL DEFAULT 'pending',
	`paymentStatus` enum('pending','successful','failed','cancelled','refunded','under_review') NOT NULL DEFAULT 'pending',
	`deliveryStatus` enum('pending','complete','failed','revoked') NOT NULL DEFAULT 'pending',
	`totalKobo` int unsigned NOT NULL,
	`currency` enum('NGN') NOT NULL DEFAULT 'NGN',
	`paymentReference` varchar(160),
	`paymentConfirmedAt` timestamp,
	`deliveredAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `orders_order_number_uq` UNIQUE(`orderNumber`),
	CONSTRAINT `orders_payment_reference_uq` UNIQUE(`paymentReference`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`provider` varchar(40) NOT NULL,
	`providerReference` varchar(160) NOT NULL,
	`amountKobo` int unsigned NOT NULL,
	`currency` enum('NGN') NOT NULL DEFAULT 'NGN',
	`status` enum('pending','successful','failed','cancelled','refunded','under_review') NOT NULL DEFAULT 'pending',
	`providerResponse` json,
	`confirmedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `payments_id` PRIMARY KEY(`id`),
	CONSTRAINT `payments_provider_reference_uq` UNIQUE(`provider`,`providerReference`)
);
--> statement-breakpoint
CREATE TABLE `product_images` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productId` int NOT NULL,
	`imageUrl` varchar(2048) NOT NULL,
	`altText` varchar(255),
	`kind` enum('screenshot','gallery') NOT NULL DEFAULT 'screenshot',
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `product_images_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `product_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productId` int NOT NULL,
	`version` varchar(64) NOT NULL,
	`releaseNotes` text,
	`androidMinVersion` varchar(64),
	`androidRecommendedVersion` varchar(64),
	`architecture` varchar(64),
	`status` enum('draft','review','available','withdrawn') NOT NULL DEFAULT 'draft',
	`releasedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `product_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `product_versions_product_version_arch_uq` UNIQUE(`productId`,`version`,`architecture`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`categoryId` int,
	`title` varchar(255) NOT NULL,
	`slug` varchar(280) NOT NULL,
	`shortDescription` varchar(500),
	`description` text,
	`priceKobo` int unsigned NOT NULL,
	`currency` enum('NGN') NOT NULL DEFAULT 'NGN',
	`coverImageUrl` varchar(2048),
	`version` varchar(64),
	`apkSizeBytes` bigint unsigned,
	`androidMinVersion` varchar(64),
	`status` enum('draft','published','archived') NOT NULL DEFAULT 'draft',
	`isAvailable` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`),
	CONSTRAINT `products_slug_uq` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `refunds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`paymentId` int NOT NULL,
	`orderId` int NOT NULL,
	`amountKobo` int unsigned NOT NULL,
	`status` enum('requested','processing','succeeded','failed','rejected') NOT NULL DEFAULT 'requested',
	`providerReference` varchar(160),
	`reason` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `refunds_id` PRIMARY KEY(`id`),
	CONSTRAINT `refunds_provider_reference_uq` UNIQUE(`providerReference`)
);
--> statement-breakpoint
CREATE TABLE `support_ticket_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ticketId` int NOT NULL,
	`authorUserId` int,
	`authorType` enum('customer','admin','system') NOT NULL DEFAULT 'customer',
	`message` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `support_ticket_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `support_tickets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`ticketNumber` varchar(80) NOT NULL,
	`userId` int NOT NULL,
	`orderId` int,
	`subject` varchar(255) NOT NULL,
	`description` text NOT NULL,
	`category` varchar(80),
	`priority` enum('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
	`status` enum('open','in_progress','resolved','closed') NOT NULL DEFAULT 'open',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`resolvedAt` timestamp,
	CONSTRAINT `support_tickets_id` PRIMARY KEY(`id`),
	CONSTRAINT `support_tickets_ticket_number_uq` UNIQUE(`ticketNumber`)
);
--> statement-breakpoint
ALTER TABLE `apk_files` ADD CONSTRAINT `apk_files_productVersionId_product_versions_id_fk` FOREIGN KEY (`productVersionId`) REFERENCES `product_versions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actorUserId_users_id_fk` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_cartId_carts_id_fk` FOREIGN KEY (`cartId`) REFERENCES `carts`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cart_items` ADD CONSTRAINT `cart_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `carts` ADD CONSTRAINT `carts_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `downloads` ADD CONSTRAINT `downloads_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `downloads` ADD CONSTRAINT `downloads_orderItemId_order_items_id_fk` FOREIGN KEY (`orderItemId`) REFERENCES `order_items`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `downloads` ADD CONSTRAINT `downloads_apkFileId_apk_files_id_fk` FOREIGN KEY (`apkFileId`) REFERENCES `apk_files`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `order_items` ADD CONSTRAINT `order_items_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `product_versions` ADD CONSTRAINT `product_versions_productId_products_id_fk` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `products` ADD CONSTRAINT `products_categoryId_categories_id_fk` FOREIGN KEY (`categoryId`) REFERENCES `categories`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_paymentId_payments_id_fk` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refunds` ADD CONSTRAINT `refunds_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_ticket_messages` ADD CONSTRAINT `support_ticket_messages_ticketId_support_tickets_id_fk` FOREIGN KEY (`ticketId`) REFERENCES `support_tickets`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_ticket_messages` ADD CONSTRAINT `support_ticket_messages_authorUserId_users_id_fk` FOREIGN KEY (`authorUserId`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `support_tickets` ADD CONSTRAINT `support_tickets_orderId_orders_id_fk` FOREIGN KEY (`orderId`) REFERENCES `orders`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `apk_files_version_status_idx` ON `apk_files` (`productVersionId`,`status`);--> statement-breakpoint
CREATE INDEX `apk_files_scan_status_idx` ON `apk_files` (`scanStatus`);--> statement-breakpoint
CREATE INDEX `audit_logs_actor_created_idx` ON `audit_logs` (`actorUserId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `audit_logs_entity_idx` ON `audit_logs` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `audit_logs_action_created_idx` ON `audit_logs` (`action`,`createdAt`);--> statement-breakpoint
CREATE INDEX `cart_items_product_idx` ON `cart_items` (`productId`);--> statement-breakpoint
CREATE INDEX `carts_user_status_idx` ON `carts` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `categories_active_sort_idx` ON `categories` (`isActive`,`sortOrder`);--> statement-breakpoint
CREATE INDEX `downloads_user_created_idx` ON `downloads` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `downloads_order_item_idx` ON `downloads` (`orderItemId`);--> statement-breakpoint
CREATE INDEX `downloads_apk_status_idx` ON `downloads` (`apkFileId`,`status`);--> statement-breakpoint
CREATE INDEX `notifications_user_created_idx` ON `notifications` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `notifications_status_created_idx` ON `notifications` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `order_items` (`orderId`);--> statement-breakpoint
CREATE INDEX `order_items_product_idx` ON `order_items` (`productId`);--> statement-breakpoint
CREATE INDEX `orders_user_created_idx` ON `orders` (`userId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `orders_status_created_idx` ON `orders` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `orders_payment_status_idx` ON `orders` (`paymentStatus`);--> statement-breakpoint
CREATE INDEX `payments_order_idx` ON `payments` (`orderId`);--> statement-breakpoint
CREATE INDEX `payments_status_created_idx` ON `payments` (`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `product_images_product_sort_idx` ON `product_images` (`productId`,`sortOrder`);--> statement-breakpoint
CREATE INDEX `product_versions_product_status_idx` ON `product_versions` (`productId`,`status`);--> statement-breakpoint
CREATE INDEX `products_catalog_idx` ON `products` (`status`,`isAvailable`,`categoryId`);--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`categoryId`);--> statement-breakpoint
CREATE INDEX `refunds_payment_status_idx` ON `refunds` (`paymentId`,`status`);--> statement-breakpoint
CREATE INDEX `refunds_order_idx` ON `refunds` (`orderId`);--> statement-breakpoint
CREATE INDEX `support_ticket_messages_ticket_created_idx` ON `support_ticket_messages` (`ticketId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `support_tickets_user_status_idx` ON `support_tickets` (`userId`,`status`);--> statement-breakpoint
CREATE INDEX `support_tickets_order_idx` ON `support_tickets` (`orderId`);

--> statement-breakpoint
INSERT INTO `categories` (`name`, `slug`, `sortOrder`, `isActive`) VALUES
  ('Action Games', 'action-games', 1, true),
  ('Adventure Games', 'adventure-games', 2, true),
  ('Racing Games', 'racing-games', 3, true),
  ('Football Games', 'football-games', 4, true),
  ('Sports Games', 'sports-games', 5, true),
  ('Shooting Games', 'shooting-games', 6, true),
  ('Simulation Games', 'simulation-games', 7, true),
  ('Strategy Games', 'strategy-games', 8, true),
  ('Offline Games', 'offline-games', 9, true),
  ('Online Multiplayer Games', 'online-multiplayer-games', 10, true),
  ('Open World Games', 'open-world-games', 11, true),
  ('Fighting Games', 'fighting-games', 12, true),
  ('Horror Games', 'horror-games', 13, true),
  ('Puzzle Games', 'puzzle-games', 14, true);
