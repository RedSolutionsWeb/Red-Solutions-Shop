-- RS Floor Sweeper sells for $425, so it no longer needs a price typed each sale.
update public.parts set price = 425, price_per_sale = false where sku = 'RS-FLOOR-SWEEPER';
