-- --------------------------------------------------------
-- 主机:                           127.0.0.1
-- 服务器版本:                        5.6+ - MySQL Community Server - GPL
-- 服务器操作系统:                      Win64
-- HeidiSQL 版本:                  12.8.0.6908
-- 已修改为兼容 MySQL 5.6
-- --------------------------------------------------------

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET NAMES utf8 */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

-- 导出  表 movie.admin_users 结构
CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `password` varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci NOT NULL,
  `created_at` datetime DEFAULT CURRENT_TIMESTAMP,
  `updated_at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `is_password_default` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 正在导出表  movie.admin_users 的数据：~1 rows (大约)
INSERT INTO `admin_users` (`id`, `username`, `password`, `created_at`, `updated_at`, `is_password_default`) VALUES
	(1, 'admin', '$2a$12$cx.FlU7cywDcUT6x3ih3pexxFi0S9obM8Jdudxhv6owPM6jPnHabC', NOW(), NOW(), 1);

-- 导出  表 movie.card_keys 结构
CREATE TABLE IF NOT EXISTS `card_keys` (
  `id` int(11) NOT NULL AUTO_INCREMENT COMMENT '邀请码ID',
  `card_key` varchar(32) COLLATE utf8mb4_general_ci NOT NULL COMMENT '邀请码',
  `days` int(11) NOT NULL COMMENT '有效天数(0:永久)',
  `status` tinyint(1) NOT NULL DEFAULT '0' COMMENT '状态(0:未使用 1:已使用)',
  `used_by` int(11) DEFAULT NULL COMMENT '使用者用户ID',
  `used_at` datetime DEFAULT NULL COMMENT '使用时间',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `remark` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '备注',
  PRIMARY KEY (`id`),
  UNIQUE KEY `card_key` (`card_key`),
  KEY `idx_status` (`status`),
  KEY `idx_used_by` (`used_by`),
  CONSTRAINT `card_keys_ibfk_1` FOREIGN KEY (`used_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=159 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='邀请码表';

-- 正在导出表  movie.card_keys 的数据：~0 rows (大约)

-- 导出  表 movie.users 结构
CREATE TABLE IF NOT EXISTS `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT COMMENT '用户ID',
  `uid` bigint DEFAULT NULL COMMENT '对外显示的随机 10 位 UID',
  `username` varchar(50) NOT NULL COMMENT '用户名',
  `email` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL COMMENT '邮箱',
  `password` varchar(255) NOT NULL COMMENT '密码(加密)',
  `nickname` varchar(50) DEFAULT NULL COMMENT '昵称',
  `avatar` varchar(255) DEFAULT NULL COMMENT '头像URL',
  `phone` varchar(20) DEFAULT NULL COMMENT '手机号',
  `status` tinyint(1) DEFAULT '1' COMMENT '状态(1:正常 0:禁用)',
  `is_vip` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否为会员(0:否 1:是)',
  `vip_expire_time` datetime DEFAULT NULL COMMENT '会员到期时间',
  `last_login_time` datetime DEFAULT NULL COMMENT '最后登录时间',
  `last_login_ip` varchar(45) DEFAULT NULL COMMENT '最后登录IP',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  `pc_token` varchar(512) DEFAULT NULL,
  `mobile_token` varchar(512) DEFAULT NULL,
  `last_play_time` datetime DEFAULT NULL COMMENT '最后播放时间',
  `active_since` datetime DEFAULT NULL COMMENT '活跃天数从何时算起',
  `ban_reason` varchar(20) DEFAULT NULL COMMENT '自动封禁原因(inactive:长期没有播放)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `uid` (`uid`),
  KEY `idx_status` (`status`),
  KEY `idx_created_at` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='用户表';

-- 正在导出表  movie.users 的数据：~1 rows (大约)

-- 导出  表 movie.user_history 结构
CREATE TABLE IF NOT EXISTS `user_history` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `history_data` text NOT NULL COMMENT '观看历史数据，JSON格式存储',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`),
  CONSTRAINT `user_history_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 正在导出表  movie.user_history 的数据：~0 rows (大约)

-- 导出  表 movie.web_info 结构
CREATE TABLE IF NOT EXISTS `web_info` (
  `id` int(11) NOT NULL,
  `web_title` text COLLATE utf8mb4_general_ci NOT NULL,
  `icon_url` text COLLATE utf8mb4_general_ci,
  `logo_url` text COLLATE utf8mb4_general_ci,
  `web_url` text COLLATE utf8mb4_general_ci,
  `carousel` text COLLATE utf8mb4_general_ci,
  `web_switch` text CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,
  `notice` text COLLATE utf8mb4_general_ci,
  `hot_list` text COLLATE utf8mb4_general_ci,
  `search_pw` text COLLATE utf8mb4_general_ci,
  `search_pw_text` text COLLATE utf8mb4_general_ci,
  `search_pw_url` text COLLATE utf8mb4_general_ci,
  `search_api` text COLLATE utf8mb4_general_ci,
  `play_center_ad` text COLLATE utf8mb4_general_ci,
  `play_bottom_ad` text COLLATE utf8mb4_general_ci,
  `home_top_ad` text CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,
  `home_bottom_ad` text COLLATE utf8mb4_general_ci,
  `search_ad` text COLLATE utf8mb4_general_ci,
  `feedback_api` text COLLATE utf8mb4_general_ci,
  `hito_switch` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL,
  `hot_switch` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci DEFAULT NULL,
  `hot_db` text COLLATE utf8mb4_general_ci,
  `webuser_switch` text COLLATE utf8mb4_general_ci,
  `app_version` text COLLATE utf8mb4_general_ci,
  `irf_info` text COLLATE utf8mb4_general_ci,
  `short` text COLLATE utf8mb4_general_ci,
  `short_search` text COLLATE utf8mb4_general_ci,
  `short_json_url` text COLLATE utf8mb4_general_ci,
  `web_pw` text CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci,
  `web_pw_text` text COLLATE utf8mb4_general_ci,
  `web_pw_url` text COLLATE utf8mb4_general_ci,
  `vip_switch` varchar(10) COLLATE utf8mb4_general_ci DEFAULT 'no' COMMENT '会员功能开关(yes/no)',
  `source_name` text COLLATE utf8mb4_general_ci,
  `vip_url` text COLLATE utf8mb4_general_ci,
  `play_stop_ad` text COLLATE utf8mb4_general_ci,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='网站信息';

-- 正在导出表  movie.web_info 的数据：~1 rows (大约)
INSERT INTO `web_info` (`id`, `web_title`, `icon_url`, `logo_url`, `web_url`, `carousel`, `web_switch`, `notice`, `hot_list`, `search_pw`, `search_pw_text`, `search_pw_url`, `search_api`, `play_center_ad`, `play_bottom_ad`, `home_top_ad`, `home_bottom_ad`, `search_ad`, `feedback_api`, `hito_switch`, `hot_switch`, `hot_db`, `webuser_switch`, `app_version`, `irf_info`, `short`, `short_search`, `short_json_url`, `web_pw`, `web_pw_text`, `web_pw_url`, `vip_switch`, `source_name`, `vip_url`, `play_stop_ad`) VALUES
	(1, '影视站', '/images/favicon.png', '', 'https://example.com', '', 'yes', '', '', '', '', '', '默认源,https://cms.xnuw.cloud/api.php/provide/vod/,,yes,no,yes,,默认解析,https://api.xnuw.cloud/?url=', '', '', '', '', '', '', 'yes', 'yes', 'https://cms.xnuw.cloud/api.php/provide/vod/', 'yes', '9.0.0', '', '', '', '', '', '', '', 'yes', '', '', '');

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40111 SET SQL_NOTES=IFNULL(@OLD_SQL_NOTES, 1) */;
