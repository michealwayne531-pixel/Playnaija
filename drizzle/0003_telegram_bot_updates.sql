CREATE TABLE `telegram_bot_updates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`updateId` varchar(32) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `telegram_bot_updates_id` PRIMARY KEY(`id`),
	CONSTRAINT `telegram_bot_updates_update_id_uq` UNIQUE(`updateId`)
);
--> statement-breakpoint
CREATE INDEX `telegram_bot_updates_created_idx` ON `telegram_bot_updates` (`createdAt`);