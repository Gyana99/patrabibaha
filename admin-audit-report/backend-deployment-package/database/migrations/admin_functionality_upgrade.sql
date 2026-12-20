-- =====================================================================
-- Admin portal upgrade
-- ---------------------------------------------------------------------
-- Adds what the admin panel needs and the database does not have yet.
-- Nothing existing is altered, emptied or dropped. Safe to run twice.
--
-- Before running: take a backup and select the right database, e.g.
--   mysql -u USER -p DATABASE_NAME < admin_functionality_upgrade.sql
-- Rollback: admin_functionality_rollback.sql
-- =====================================================================

-- 1. advertisement
--    Why: "Advertisement > Banner Adv" (/banner-adv) lists, uploads, publishes and deletes rows here
--    (POST /bannerAdv), and the public site reads it for its banners. Both fail while it is missing.
--    The definition is the one of the original database. IF NOT EXISTS leaves an existing table,
--    and its rows, untouched.
--      image      file name under storage/Advertisement/banner/
--      status     0 = unpublished, 1 = published
--      type       1, 2 or 3 = position on the public site
--      global     1 = shown everywhere, 0 = only for the chosen country / state / city
--      city       JSON list of city names
CREATE TABLE IF NOT EXISTS `advertisement` (
  `id`         INT(11)      NOT NULL AUTO_INCREMENT,
  `image`      VARCHAR(100) DEFAULT NULL,
  `status`     INT(11)      DEFAULT 0,
  `type`       INT(11)      DEFAULT 0,
  `created_At` VARCHAR(45)  DEFAULT NULL,
  `global`     INT(11)      DEFAULT 0,
  `country`    VARCHAR(45)  DEFAULT NULL,
  `state`      VARCHAR(45)  DEFAULT NULL,
  `city`       TEXT         DEFAULT NULL,
  `expirydate` VARCHAR(45)  DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------
-- OPTIONAL, not run by default: hashed admin passwords
--    admin.Password is VARCHAR(45) and holds plain text. The API already accepts a bcrypt hash, but
--    a hash is 60 characters long and needs a wider column. Widening keeps every stored value.
--    Hash a password with:  node -e "require('bcrypt').hash(process.argv[1],12).then(console.log)" 'NEW'
-- ALTER TABLE `admin` MODIFY `Password` VARCHAR(255) DEFAULT NULL;
