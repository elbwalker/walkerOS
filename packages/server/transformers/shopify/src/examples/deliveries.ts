// Webhook bodies as Shopify signs them, cut to the fields the examples use.
// The signatures are made with the secret in step.ts, for example:
// printf %s "$rawBody" | openssl dgst -sha256 -hmac example-webhook-secret -binary | base64

/** REST order 450789469 with subtotal_price 587.00: 597.00 minus the 10.00 discount, as its own total says. */
export const order = {
  signature: 'u3jTzf6bHHIWZVveVLRUOraBvojrlZUeucBmfxd9YGY=',
  rawBody:
    '{"id":450789469,"checkout_token":"bd5a8aa1ecd019dd3520ff791ee3a24c","customer":{"id":207119551},"discount_applications":[{"target_type":"line_item","type":"discount_code","value":"10.0","value_type":"fixed_amount","allocation_method":"across","target_selection":"all","code":"TENOFF"}],"discount_codes":[{"code":"TENOFF","amount":"10.00","type":"fixed_amount"}],"financial_status":"partially_refunded","payment_gateway_names":["bogus"],"processed_at":"2008-01-10T11:00:00-05:00","source_name":"web","subtotal_price":"587.00","subtotal_price_set":{"presentment_money":{"amount":"587.00","currency_code":"USD"}},"test":false,"total_price_set":{"presentment_money":{"amount":"598.94","currency_code":"USD"}},"total_tax_set":{"presentment_money":{"amount":"11.94","currency_code":"USD"}},"line_items":[{"id":466157049,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"green","sku":"IPOD2008GREEN","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.34","currency_code":"USD"}},"discount_application_index":0}]},{"id":518995019,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"red","sku":"IPOD2008RED","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.33","currency_code":"USD"}},"discount_application_index":0}]},{"id":703073504,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"black","sku":"IPOD2008BLACK","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.33","currency_code":"USD"}},"discount_application_index":0}]}],"shipping_lines":[{"price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}},"discounted_price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}}}]}',
};

/** The same order with the customer email. */
export const orderWithEmail = {
  signature: 'QDYaP8co9HZbuYVA7OQ8WXk51enMsJdYDMGMWf03VmA=',
  rawBody:
    '{"email":"bob.norman@mail.example.com","id":450789469,"checkout_token":"bd5a8aa1ecd019dd3520ff791ee3a24c","customer":{"id":207119551},"discount_applications":[{"target_type":"line_item","type":"discount_code","value":"10.0","value_type":"fixed_amount","allocation_method":"across","target_selection":"all","code":"TENOFF"}],"discount_codes":[{"code":"TENOFF","amount":"10.00","type":"fixed_amount"}],"financial_status":"partially_refunded","payment_gateway_names":["bogus"],"processed_at":"2008-01-10T11:00:00-05:00","source_name":"web","subtotal_price":"587.00","subtotal_price_set":{"presentment_money":{"amount":"587.00","currency_code":"USD"}},"test":false,"total_price_set":{"presentment_money":{"amount":"598.94","currency_code":"USD"}},"total_tax_set":{"presentment_money":{"amount":"11.94","currency_code":"USD"}},"line_items":[{"id":466157049,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"green","sku":"IPOD2008GREEN","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.34","currency_code":"USD"}},"discount_application_index":0}]},{"id":518995019,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"red","sku":"IPOD2008RED","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.33","currency_code":"USD"}},"discount_application_index":0}]},{"id":703073504,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"black","sku":"IPOD2008BLACK","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.33","currency_code":"USD"}},"discount_application_index":0}]}],"shipping_lines":[{"price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}},"discounted_price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}}}]}',
};

/** Constructed: the same order, paid in EUR in a USD shop. */
export const orderInEuro = {
  signature: 'TQTUQBAundXJ8TnVrWVyas2cysyDzqPgM1RxCCvCZh4=',
  rawBody:
    '{"id":450789469,"checkout_token":"bd5a8aa1ecd019dd3520ff791ee3a24c","customer":{"id":207119551},"discount_applications":[{"target_type":"line_item","type":"discount_code","value":"10.0","value_type":"fixed_amount","allocation_method":"across","target_selection":"all","code":"TENOFF"}],"discount_codes":[{"code":"TENOFF","amount":"10.00","type":"fixed_amount"}],"financial_status":"partially_refunded","payment_gateway_names":["bogus"],"processed_at":"2008-01-10T11:00:00-05:00","source_name":"web","subtotal_price":"587.00","subtotal_price_set":{"shop_money":{"amount":"587.00","currency_code":"USD"},"presentment_money":{"amount":"528.30","currency_code":"EUR"}},"test":false,"total_price_set":{"shop_money":{"amount":"598.94","currency_code":"USD"},"presentment_money":{"amount":"539.05","currency_code":"EUR"}},"total_tax_set":{"shop_money":{"amount":"11.94","currency_code":"USD"},"presentment_money":{"amount":"10.75","currency_code":"EUR"}},"line_items":[{"id":466157049,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"green","sku":"IPOD2008GREEN","vendor":null,"quantity":1,"price_set":{"shop_money":{"amount":"199.00","currency_code":"USD"},"presentment_money":{"amount":"179.10","currency_code":"EUR"}},"discount_allocations":[{"amount_set":{"shop_money":{"amount":"3.34","currency_code":"USD"},"presentment_money":{"amount":"3.00","currency_code":"EUR"}},"discount_application_index":0}]},{"id":518995019,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"red","sku":"IPOD2008RED","vendor":null,"quantity":1,"price_set":{"shop_money":{"amount":"199.00","currency_code":"USD"},"presentment_money":{"amount":"179.10","currency_code":"EUR"}},"discount_allocations":[{"amount_set":{"shop_money":{"amount":"3.33","currency_code":"USD"},"presentment_money":{"amount":"3.00","currency_code":"EUR"}},"discount_application_index":0}]},{"id":703073504,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"black","sku":"IPOD2008BLACK","vendor":null,"quantity":1,"price_set":{"shop_money":{"amount":"199.00","currency_code":"USD"},"presentment_money":{"amount":"179.10","currency_code":"EUR"}},"discount_allocations":[{"amount_set":{"shop_money":{"amount":"3.33","currency_code":"USD"},"presentment_money":{"amount":"3.00","currency_code":"EUR"}},"discount_application_index":0}]}],"shipping_lines":[{"price_set":{"shop_money":{"amount":"0.00","currency_code":"USD"},"presentment_money":{"amount":"0.00","currency_code":"EUR"}},"discounted_price_set":{"shop_money":{"amount":"0.00","currency_code":"USD"},"presentment_money":{"amount":"0.00","currency_code":"EUR"}}}]}',
};

/** The same order without its subtotal. */
export const orderWithoutSubtotal = {
  signature: 'GqElKwvIOU5DJPHvL8U1SCtCCsL+l4bfhZzrRJA3tRs=',
  rawBody:
    '{"id":450789469,"checkout_token":"bd5a8aa1ecd019dd3520ff791ee3a24c","customer":{"id":207119551},"discount_applications":[{"target_type":"line_item","type":"discount_code","value":"10.0","value_type":"fixed_amount","allocation_method":"across","target_selection":"all","code":"TENOFF"}],"discount_codes":[{"code":"TENOFF","amount":"10.00","type":"fixed_amount"}],"financial_status":"partially_refunded","payment_gateway_names":["bogus"],"processed_at":"2008-01-10T11:00:00-05:00","source_name":"web","test":false,"total_price_set":{"presentment_money":{"amount":"598.94","currency_code":"USD"}},"total_tax_set":{"presentment_money":{"amount":"11.94","currency_code":"USD"}},"line_items":[{"id":466157049,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"green","sku":"IPOD2008GREEN","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.34","currency_code":"USD"}},"discount_application_index":0}]},{"id":518995019,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"red","sku":"IPOD2008RED","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.33","currency_code":"USD"}},"discount_application_index":0}]},{"id":703073504,"product_id":632910392,"title":"IPod Nano - 8gb","variant_title":"black","sku":"IPOD2008BLACK","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"199.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.33","currency_code":"USD"}},"discount_application_index":0}]}],"shipping_lines":[{"price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}},"discounted_price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}}}]}',
};

/** Constructed: a product discount, an order discount and free shipping by code. */
export const orderDiscounts = {
  signature: 'it5v4waZrWdcBMhemLXDRG5yC/Cug+z5xtpIlulF+R0=',
  rawBody:
    '{"id":1001,"checkout_token":"c1001","customer":{"id":2001},"discount_applications":[{"target_type":"line_item","type":"automatic","value":"10.0","value_type":"fixed_amount","allocation_method":"across","target_selection":"entitled","title":"Ten off mugs"},{"target_type":"line_item","type":"discount_code","value":"10.0","value_type":"percentage","allocation_method":"across","target_selection":"all","code":"TENPERCENT"},{"target_type":"shipping_line","type":"discount_code","value":"100.0","value_type":"percentage","allocation_method":"each","target_selection":"all","code":"FREESHIP"}],"discount_codes":[{"code":"TENPERCENT","amount":"12.00","type":"percentage"},{"code":"FREESHIP","amount":"4.90","type":"shipping"}],"financial_status":"paid","payment_gateway_names":["shopify_payments"],"processed_at":"2026-12-24T10:00:00+00:00","source_name":"web","subtotal_price":"108.00","subtotal_price_set":{"presentment_money":{"amount":"108.00","currency_code":"USD"}},"test":false,"total_price_set":{"presentment_money":{"amount":"108.00","currency_code":"USD"}},"total_tax_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}},"total_shipping_price_set":{"presentment_money":{"amount":"4.90","currency_code":"USD"}},"line_items":[{"id":11,"product_id":101,"title":"Mug","variant_title":"Blue","sku":"MUG-BLUE","vendor":"Example Goods","quantity":2,"price_set":{"presentment_money":{"amount":"50.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"10.00","currency_code":"USD"}},"discount_application_index":0},{"amount_set":{"presentment_money":{"amount":"9.00","currency_code":"USD"}},"discount_application_index":1}]},{"id":12,"product_id":102,"title":"Plate","variant_title":null,"sku":"","vendor":"Example Goods","quantity":1,"price_set":{"presentment_money":{"amount":"30.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"3.00","currency_code":"USD"}},"discount_application_index":1}]}],"shipping_lines":[{"price_set":{"presentment_money":{"amount":"4.90","currency_code":"USD"}},"discounted_price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}},"discount_allocations":[{"amount_set":{"presentment_money":{"amount":"4.90","currency_code":"USD"}},"discount_application_index":2}]}]}',
};

/** Webhook sample orders/create, ids above 2^53. */
export const orderLargeIds = {
  signature: 'J/ggpCLaHBmy2ieSR69rL21df+BJFNdFtZSZ4qAfvhc=',
  rawBody:
    '{"id":820982911946154508,"checkout_token":null,"customer":{"id":115310627314723954},"discount_applications":[],"discount_codes":[],"financial_status":"voided","payment_gateway_names":["visa","bogus"],"processed_at":"2021-12-31T19:00:00-05:00","source_name":"web","subtotal_price":"404.95","subtotal_price_set":{"presentment_money":{"amount":"404.95","currency_code":"USD"}},"test":true,"total_price_set":{"presentment_money":{"amount":"404.95","currency_code":"USD"}},"total_tax_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}},"line_items":[{"id":487817672276298554,"product_id":788032119674292922,"title":"Aviator sunglasses","variant_title":null,"sku":"SKU2006-001","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"89.99","currency_code":"USD"}},"discount_allocations":[]},{"id":789012345678901234,"product_id":null,"title":"Lens Protection Plan (2 Year)","variant_title":null,"sku":"LENS-PROTECT-2YR","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"19.99","currency_code":"USD"}},"discount_allocations":[]},{"id":890123456789012345,"product_id":null,"title":"Premium Leather Case","variant_title":null,"sku":"CASE-LEATHER-PREM","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"24.99","currency_code":"USD"}},"discount_allocations":[]},{"id":976318377106520349,"product_id":788032119674292922,"title":"Mid-century lounger","variant_title":null,"sku":"SKU2006-020","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"159.99","currency_code":"USD"}},"discount_allocations":[]},{"id":315789986012684393,"product_id":788032119674292922,"title":"Coffee table","variant_title":null,"sku":"SKU2006-035","vendor":null,"quantity":1,"price_set":{"presentment_money":{"amount":"119.99","currency_code":"USD"}},"discount_allocations":[]}],"shipping_lines":[{"price_set":{"presentment_money":{"amount":"10.00","currency_code":"USD"}},"discounted_price_set":{"presentment_money":{"amount":"0.00","currency_code":"USD"}}}]}',
};

/** Webhook sample orders/cancelled. */
export const orderCancelled = {
  signature: '/2/qPKp+l9mJ6zhyIlUrVyRnGg/kF343lA/sO8zILUE=',
  rawBody:
    '{"id":820982911946154508,"cancel_reason":"customer","cancelled_at":"2021-12-31T19:00:00-05:00","financial_status":"voided"}',
};

/** Webhook sample orders/updated. */
export const orderUpdated = {
  signature: 'Sq0UfKO2EwXQyHCVqgLkdrwX8WPLUaUykmI++G5IQ1s=',
  rawBody:
    '{"id":820982911946154508,"updated_at":"2021-12-31T19:00:00-05:00","financial_status":"voided"}',
};

/** Webhook sample refunds/create, two transactions without a currency. */
export const refund = {
  signature: 'Ked36pBaUR8d+5RtRl8vCtWKkT0vDpFqs5yhl4rqGzo=',
  rawBody:
    '{"id":890088186047892319,"order_id":820982911946154508,"processed_at":"2021-12-31T19:00:00-05:00","refund_line_items":[{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"89.99","currency_code":"USD"}},"line_item":{"id":487817672276298554,"product_id":788032119674292922,"title":"Aviator sunglasses","variant_title":null,"sku":"SKU2006-001","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"19.99","currency_code":"USD"}},"line_item":{"id":789012345678901234,"product_id":null,"title":"Lens Protection Plan (2 Year)","variant_title":null,"sku":"LENS-PROTECT-2YR","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"24.99","currency_code":"USD"}},"line_item":{"id":890123456789012345,"product_id":null,"title":"Premium Leather Case","variant_title":null,"sku":"CASE-LEATHER-PREM","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"159.99","currency_code":"USD"}},"line_item":{"id":976318377106520349,"product_id":788032119674292922,"title":"Mid-century lounger","variant_title":null,"sku":"SKU2006-020","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"119.99","currency_code":"USD"}},"line_item":{"id":315789986012684393,"product_id":788032119674292922,"title":"Coffee table","variant_title":null,"sku":"SKU2006-035","vendor":null}}],"transactions":[{"kind":"refund","status":"success","amount":"75.00","currency":null},{"kind":"refund","status":"success","amount":"10.00","currency":null}]}',
};

/** Constructed: a second, pending refund of the same order. */
export const secondRefund = {
  signature: 'cVZNfR1iKybGBwc4eGc+bOvtE/EB8YSiZapWOD5No4o=',
  rawBody:
    '{"id":890088186047892320,"order_id":820982911946154508,"processed_at":"2021-12-31T19:00:00-05:00","refund_line_items":[],"transactions":[{"kind":"refund","status":"pending","amount":"20.00","currency":"USD"}]}',
};

/** Constructed: the same refund, its payment failed. */
export const refundWithoutMoney = {
  signature: 'ZooFWz1G/NWykQfDL6zaB+rySFvpsGCV0orp2fU4J1A=',
  rawBody:
    '{"id":890088186047892319,"order_id":820982911946154508,"processed_at":"2021-12-31T19:00:00-05:00","refund_line_items":[{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"89.99","currency_code":"USD"}},"line_item":{"id":487817672276298554,"product_id":788032119674292922,"title":"Aviator sunglasses","variant_title":null,"sku":"SKU2006-001","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"19.99","currency_code":"USD"}},"line_item":{"id":789012345678901234,"product_id":null,"title":"Lens Protection Plan (2 Year)","variant_title":null,"sku":"LENS-PROTECT-2YR","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"24.99","currency_code":"USD"}},"line_item":{"id":890123456789012345,"product_id":null,"title":"Premium Leather Case","variant_title":null,"sku":"CASE-LEATHER-PREM","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"159.99","currency_code":"USD"}},"line_item":{"id":976318377106520349,"product_id":788032119674292922,"title":"Mid-century lounger","variant_title":null,"sku":"SKU2006-020","vendor":null}},{"quantity":1,"subtotal_set":{"presentment_money":{"amount":"119.99","currency_code":"USD"}},"line_item":{"id":315789986012684393,"product_id":788032119674292922,"title":"Coffee table","variant_title":null,"sku":"SKU2006-035","vendor":null}}],"transactions":[{"kind":"refund","status":"failure","amount":"75.00","currency":"USD"},{"kind":"void","status":"success","amount":"10.00","currency":"USD"}]}',
};

/** Webhook sample draft_orders/create. */
export const draftOrder = {
  signature: 'TdE8G+wa6mJpqu1Vt7QUJcuszs/Ep4vLsrOpK13XhaE=',
  rawBody:
    '{"id":890612572568261625,"status":"open","created_at":"2021-12-31T19:00:00-05:00"}',
};

/** Webhook sample carts/update. */
export const cart = {
  signature: 'uQ3vZBx+peNzV58gRTgEKGYGp5m3ONQhX7xHX0oD6K8=',
  rawBody: '{"id":"exampleCartId","token":"exampleCartId"}',
};

/** An XML delivery. */
export const notJson = {
  signature: 'sNRCfOkRC/cqphBRCtBxfKuh4Y8Bbw8pUEQbfmr2PwM=',
  rawBody: '<xml/>',
};
