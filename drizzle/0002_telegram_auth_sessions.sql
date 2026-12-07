CREATE TABLE `telegram_auth_exchanges` (
	`id` int AUTO_INCREMENT NOT NULL,
	`initDataHash` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `telegram_auth_exchanges_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_auth_exchanges_hash_uq` UNIQUE(`initDataHash`)
);
--> statement-breakpoint
CREATE TABLE `telegram_customer_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`tokenHash` varchar(64) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `telegram_customer_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_customer_sessions_token_uq` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `telegram_profiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`telegramId` varchar(32) NOT NULL,
	`username` varchar(64),
	`firstName` varchar(128) NOT NULL,
	`lastName` varchar(128),
	`languageCode` varchar(32),
	`photoUrl` varchar(2048),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `telegram_profiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_profiles_user_uq` UNIQUE(`userId`),
	CONSTRAINT `telegram_profiles_telegram_id_uq` UNIQUE(`telegramId`)
);
--> statement-breakpoint
ALTER TABLE `telegram_customer_sessions` ADD CONSTRAINT `telegram_customer_sessions_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `telegram_profiles` ADD CONSTRAINT `telegram_profiles_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `telegram_auth_exchanges_created_idx` ON `telegram_auth_exchanges` (`createdAt`);--> statement-breakpoint
CREATE INDEX `telegram_customer_sessions_user_expiry_idx` ON `telegram_customer_sessions` (`userId`,`expiresAt`);--> statement-breakpoint
CREATE INDEX `telegram_customer_sessions_expiry_idx` ON `telegram_customer_sessions` (`expiresAt`);--> statement-breakpoint
CREATE INDEX `telegram_profiles_username_idx` ON `telegram_profiles` (`username`);