-- Mercados: countries each user may open (empty = all)
ALTER TABLE "User" ADD COLUMN "markets" TEXT[] DEFAULT ARRAY[]::TEXT[];
