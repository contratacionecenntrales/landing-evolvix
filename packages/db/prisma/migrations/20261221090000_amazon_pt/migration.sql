-- Portugal as a market: Portuguese buyers on amazon.es (Amazon.es fees, Portuguese VAT).
ALTER TYPE "Marketplace" ADD VALUE IF NOT EXISTS 'AMAZON_PT' AFTER 'AMAZON_ES';
