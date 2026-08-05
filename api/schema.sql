-- ============================================================
-- Saraba Sheet Database Schema
-- ============================================================
-- Run this file to initialize the database.
--
-- Usage:
--   mysql -u root -p < schema.sql
--   or import via phpMyAdmin / MySQL Workbench
-- ============================================================

-- Create database if it doesn't exist
CREATE DATABASE IF NOT EXISTS `nextstarabasheet`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `spreadsheet_app`;

-- ============================================================
-- Users table
-- ============================================================
CREATE TABLE IF NOT EXISTS `users` (
  `id`            VARCHAR(36)     PRIMARY KEY,
  `email`         VARCHAR(255)    NOT NULL UNIQUE,
  `name`          VARCHAR(255)    NOT NULL,
  `password_hash` VARCHAR(255)    NOT NULL,
  `role`          ENUM('admin','user') DEFAULT 'user',
  `created_at`    TIMESTAMP       DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    TIMESTAMP       DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Workbooks table
-- ============================================================
CREATE TABLE IF NOT EXISTS `workbooks` (
  `id`         VARCHAR(36)  PRIMARY KEY,
  `user_id`    VARCHAR(36)  NOT NULL,
  `name`       VARCHAR(255) NOT NULL DEFAULT 'Untitled Workbook',
  `data`       JSON         NOT NULL,
  `created_at` TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_user_id`    (`user_id`),
  INDEX `idx_updated_at` (`updated_at`),
  CONSTRAINT `fk_workbook_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Audit log table
-- ============================================================
CREATE TABLE IF NOT EXISTS `audit_log` (
  `id`          VARCHAR(36)  PRIMARY KEY,
  `workbook_id` VARCHAR(36)  NOT NULL,
  `user_id`     VARCHAR(36)  NOT NULL,
  `user_name`   VARCHAR(255),
  `user_role`   ENUM('admin','user') DEFAULT 'user',
  `action`      VARCHAR(100) NOT NULL,
  `detail`      TEXT,
  `created_at`  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_workbook_id` (`workbook_id`),
  INDEX `idx_user_id`     (`user_id`),
  INDEX `idx_created_at`  (`created_at`),
  CONSTRAINT `fk_audit_workbook` FOREIGN KEY (`workbook_id`) REFERENCES `workbooks`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_audit_user`     FOREIGN KEY (`user_id`)     REFERENCES `users`(`id`)     ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Sessions table (optional, for server-side sessions)
-- ============================================================
CREATE TABLE IF NOT EXISTS `sessions` (
  `id`         VARCHAR(36)  PRIMARY KEY,
  `user_id`    VARCHAR(36)  NOT NULL,
  `token`      VARCHAR(255) NOT NULL UNIQUE,
  `expires_at` TIMESTAMP    NOT NULL,
  `created_at` TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
  INDEX `idx_token`      (`token`),
  INDEX `idx_user_id`    (`user_id`),
  INDEX `idx_expires_at` (`expires_at`),
  CONSTRAINT `fk_session_user` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Default admin user (password: admin123)
-- ============================================================
INSERT INTO `users` (`id`, `email`, `name`, `password_hash`, `role`)
VALUES (
  'u-admin-001',
  'admin@demo.app',
  'Admin',
  '$2y$10$8K1p/a0dL1LXMIgoEDFrPO9Gf4w8MjY0YkS5z6kL2qN4mJ7hX9vGy',
  'admin'
)
ON DUPLICATE KEY UPDATE `email` = VALUES(`email`);

-- ============================================================
-- Default standard user (password: user123)
-- ============================================================
INSERT INTO `users` (`id`, `email`, `name`, `password_hash`, `role`)
VALUES (
  'u-user-001',
  'user@demo.app',
  'Standard User',
  '$2y$10$9K2q/b1eM2MynJbzFGHsQPAHx5z9nKZ1ZlT6u7mL3rO5nK8iY0wHz',
  'user'
)
ON DUPLICATE KEY UPDATE `email` = VALUES(`email`);

-- ============================================================
-- Done!
-- ============================================================
