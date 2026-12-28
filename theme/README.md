# Low stock label for Dawn

Shows "Low stock: 3 items left" under the price on the product page. Written for Dawn 16.2.0.

The label appears only when all of these are true:

- Shopify tracks the variant's stock.
- The variant stops selling at zero.
- The variant can be bought, and its stock is between 1 and the threshold.

Shopify gives the theme one number for each variant, so the label does not show stock by location.

## Install

Work on a copy. Never edit the live theme.

1. In the Shopify admin, open **Online Store > Themes**. On Dawn, open the **...** menu and choose **Duplicate**.
2. On the copy, open the **...** menu and choose **Edit code**.
3. In `snippets`, add a file named `low-stock.liquid`. Paste in everything from [snippets/low-stock.liquid](snippets/low-stock.liquid) and save.
4. Open `sections/main-product.liquid` and search for `when 'price'`. Add the `low-stock` line below, **before** the closing `</div>`, and save:

   ```liquid
   <div id="price-{{ section.id }}" role="status" {{ block.shopify_attributes }}>
     {%- render 'price',
       product: product,
       use_variant: true,
       show_badges: true,
       price_class: 'price--large'
     -%}
     {% render 'low-stock', variant: product.selected_or_first_available_variant %}
   </div>
   ```

   The position matters. Dawn refreshes only what is inside this `<div>` when a shopper changes variant.

5. Open `config/settings_schema.json`. At the very end, add a comma after the last `}` and paste this before the final `]`:

   ```json
   {
     "name": "Low stock label",
     "settings": [
       {
         "type": "range",
         "id": "low_stock_threshold",
         "min": 0,
         "max": 100,
         "step": 1,
         "default": 5,
         "label": "Show the label at this stock or lower",
         "info": "0 turns the label off."
       }
     ]
   }
   ```

6. Open `locales/en.default.json` and search for `"products": {`. Use the match followed by `"product": {`. Paste this on a new line between the two:

   ```json
   "low_stock": {
     "one": "Low stock: {{ count }} item left",
     "other": "Low stock: {{ count }} items left"
   },
   ```

   If the store sells in other languages, add the translated text at the same place in each of those files in `locales`.

7. Preview the copy and go through the checklist. Publish it only when every line passes.

Change the threshold under **Customize > Theme settings > Low stock label**.

Dawn has its own **Inventory status** block, which also shows a low stock message. If the product page uses it, hide it so shoppers do not see two messages.

## Remove

If the original theme is still there, publish it and delete the copy. Otherwise, in this order:

1. Delete the `low-stock` line from `sections/main-product.liquid`.
2. Delete `snippets/low-stock.liquid`.
3. Delete the "Low stock label" group from `config/settings_schema.json`, and the comma before it.
4. Delete `low_stock` from `locales/en.default.json` and any other language file you changed.

## Checklist

Use the preview of the copy with the threshold at 5. The stock is the total over all locations.

| Check | Expected |
| --- | --- |
| [ ] Tracked, stock 5 | "Low stock: 5 items left" |
| [ ] Tracked, stock 1 | "Low stock: 1 item left" |
| [ ] Tracked, stock 6 | No label |
| [ ] Untracked ("Track quantity" off) | No label |
| [ ] Sold out, stock 0 | No label |
| [ ] Oversellable ("Continue selling when out of stock" on), stock 3 | No label |
| [ ] Change from a variant with stock 6 to one with stock 3, without reloading | The label appears |
| [ ] Change from stock 3 to stock 1 | The number changes |
| [ ] Change back to stock 6, then to a sold-out variant | The label disappears and stays away |
| [ ] Choose a combination that does not exist, then one with stock 3 | The price and label go away, then come back |
| [ ] Threshold set to 0 | No label on any variant |
| [ ] Phone width, and each colour scheme used on product pages | The label is easy to read |
