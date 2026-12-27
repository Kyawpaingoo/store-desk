-- Neon sorts with C.UTF-8, which puts every capital letter before the small ones.
ALTER TABLE "variants"
    ALTER COLUMN "sku" TYPE TEXT COLLATE "en-x-icu",
    ALTER COLUMN "product_title" TYPE TEXT COLLATE "en-x-icu",
    ALTER COLUMN "variant_title" TYPE TEXT COLLATE "en-x-icu";
