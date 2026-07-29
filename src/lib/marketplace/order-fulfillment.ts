export type FulfillmentComponent = {
  name: string;
  quantity: number;
};

export type FulfillmentSkuSummary = {
  sku: string;
  quantity: number;
  components: FulfillmentComponent[];
  isParsed: boolean;
};

export type FulfillmentSummary = {
  orderCount: number;
  itemQuantity: number;
  components: FulfillmentComponent[];
  skus: FulfillmentSkuSummary[];
  unparsedSkuCount: number;
};

type FulfillmentOrder = {
  items: Array<{
    name: string;
    externalSku: string | null;
    quantity: number;
  }>;
};

const normalizeSpaces = (value: string) => value.trim().replace(/\s+/g, ' ');
const comparisonKey = (value: string) => normalizeSpaces(value).toLocaleLowerCase('id-ID');

/**
 * SKU bundle format:
 * - "1 Rangu"
 * - "2 Rangu + 1 Suwir"
 * - "2x Rangu + 1x Suwir"
 *
 * Every segment must have an explicit quantity so a product code such as
 * "PAKET-250G" is never mistaken for a bundle composition.
 */
export function parseSkuComponents(sku: string): FulfillmentComponent[] | null {
  const segments = sku
    .split('+')
    .map(normalizeSpaces)
    .filter(Boolean);

  if (segments.length === 0) return null;

  const parsed: FulfillmentComponent[] = [];
  for (const segment of segments) {
    const match = segment.match(/^(\d+(?:[.,]\d+)?)\s*(?:x|×)?\s+(.+)$/i);
    if (!match) return null;

    const quantity = Number(match[1].replace(',', '.'));
    const name = normalizeSpaces(match[2]);
    if (!Number.isFinite(quantity) || quantity <= 0 || !name) return null;
    parsed.push({ name, quantity });
  }

  return parsed;
}

export function summarizeFulfillmentOrders(orders: FulfillmentOrder[]): FulfillmentSummary {
  const componentTotals = new Map<string, FulfillmentComponent>();
  const skuTotals = new Map<
    string,
    {
      sku: string;
      quantity: number;
      parsed: FulfillmentComponent[] | null;
    }
  >();
  let itemQuantity = 0;

  for (const order of orders) {
    for (const item of order.items) {
      const quantity = Number(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) continue;

      itemQuantity += quantity;
      const externalSku = item.externalSku ? normalizeSpaces(item.externalSku) : '';
      const skuLabel = externalSku || `Tanpa SKU · ${normalizeSpaces(item.name) || 'Produk'}`;
      const skuKey = comparisonKey(skuLabel);
      const existingSku = skuTotals.get(skuKey);
      const parsed = externalSku ? parseSkuComponents(externalSku) : null;

      if (existingSku) {
        existingSku.quantity += quantity;
      } else {
        skuTotals.set(skuKey, { sku: skuLabel, quantity, parsed });
      }

      if (!parsed) continue;
      for (const component of parsed) {
        const key = comparisonKey(component.name);
        const contribution = component.quantity * quantity;
        const existingComponent = componentTotals.get(key);
        if (existingComponent) {
          existingComponent.quantity += contribution;
        } else {
          componentTotals.set(key, { name: component.name, quantity: contribution });
        }
      }
    }
  }

  const skus = [...skuTotals.values()]
    .map<FulfillmentSkuSummary>((entry) => ({
      sku: entry.sku,
      quantity: entry.quantity,
      isParsed: Boolean(entry.parsed),
      components:
        entry.parsed?.map((component) => ({
          name: component.name,
          quantity: component.quantity * entry.quantity,
        })) ?? [],
    }))
    .sort(
      (left, right) =>
        right.quantity - left.quantity || left.sku.localeCompare(right.sku, 'id-ID')
    );

  return {
    orderCount: orders.length,
    itemQuantity,
    components: [...componentTotals.values()].sort(
      (left, right) =>
        right.quantity - left.quantity || left.name.localeCompare(right.name, 'id-ID')
    ),
    skus,
    unparsedSkuCount: skus.filter((entry) => !entry.isParsed).length,
  };
}
