-- Última red de seguridad en la BD: aunque un bug de la app lo intente, estas reglas no se violan.

-- El stock de una variante nunca queda negativo (la confirmación de pedidos ya lo garantiza;
-- esto cubre cualquier camino futuro que se olvide de hacerlo).
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_stock_no_negativo" CHECK ("stock" >= 0);

-- Un ítem de pedido siempre tiene cantidad positiva.
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_quantity_positiva" CHECK ("quantity" > 0);

-- Precios y totales nunca negativos.
ALTER TABLE "Product" ADD CONSTRAINT "Product_basePrice_no_negativo" CHECK ("basePrice" >= 0);
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_priceOverride_no_negativo" CHECK ("priceOverride" IS NULL OR "priceOverride" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_total_no_negativo" CHECK ("total" >= 0);

-- StoreSettings es una fila única.
ALTER TABLE "StoreSettings" ADD CONSTRAINT "StoreSettings_fila_unica" CHECK ("id" = 1);
