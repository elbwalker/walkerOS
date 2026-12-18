import type { Env, IdentifyInstance, RevenueInstance } from '../types';

const noopPromise = () => ({ promise: Promise.resolve() });

/** Records its operations; its JSON form is what the examples' outs show. */
class MockIdentify implements IdentifyInstance {
  private ops: Record<string, Record<string, unknown>> = {};
  private unsets: string[] = [];
  private cleared = false;
  private op(name: string, property: string, value: unknown) {
    this.ops[name] = { ...this.ops[name], [property]: value };
    return this;
  }
  set(property: string, value: unknown) {
    return this.op('set', property, value);
  }
  setOnce(property: string, value: unknown) {
    return this.op('setOnce', property, value);
  }
  add(property: string, value: number) {
    return this.op('add', property, value);
  }
  append(property: string, value: unknown) {
    return this.op('append', property, value);
  }
  prepend(property: string, value: unknown) {
    return this.op('prepend', property, value);
  }
  preInsert(property: string, value: unknown) {
    return this.op('preInsert', property, value);
  }
  postInsert(property: string, value: unknown) {
    return this.op('postInsert', property, value);
  }
  remove(property: string, value: unknown) {
    return this.op('remove', property, value);
  }
  unset(property: string) {
    this.unsets.push(property);
    return this;
  }
  clearAll() {
    this.cleared = true;
    return this;
  }
  toJSON() {
    return {
      ...this.ops,
      ...(this.unsets.length ? { unset: this.unsets } : {}),
      ...(this.cleared ? { clearAll: true } : {}),
    };
  }
}

/** Records its fields; its JSON form is what the examples' outs show. */
class MockRevenue implements RevenueInstance {
  private fields: Record<string, unknown> = {};
  private field(name: string, value: unknown) {
    this.fields[name] = value;
    return this;
  }
  setProductId(id: string) {
    return this.field('productId', id);
  }
  setPrice(price: number) {
    return this.field('price', price);
  }
  setQuantity(quantity: number) {
    return this.field('quantity', quantity);
  }
  setRevenueType(type: string) {
    return this.field('revenueType', type);
  }
  setCurrency(currency: string) {
    return this.field('currency', currency);
  }
  setRevenue(revenue: number) {
    return this.field('revenue', revenue);
  }
  setReceipt(receipt: string) {
    return this.field('receipt', receipt);
  }
  setReceiptSig(signature: string) {
    return this.field('receiptSig', signature);
  }
  setEventProperties(properties: Record<string, unknown>) {
    return this.field('eventProperties', properties);
  }
  toJSON() {
    return this.fields;
  }
}

export const init: Env | undefined = {
  amplitude: {
    init: noopPromise,
    track: noopPromise,
    identify: noopPromise,
    revenue: noopPromise,
    setGroup: noopPromise,
    groupIdentify: noopPromise,
    flush: noopPromise,
    Identify: MockIdentify,
    Revenue: MockRevenue,
  },
};

export const push: Env = {
  amplitude: {
    init: noopPromise,
    track: noopPromise,
    identify: noopPromise,
    revenue: noopPromise,
    setGroup: noopPromise,
    groupIdentify: noopPromise,
    flush: noopPromise,
    Identify: MockIdentify,
    Revenue: MockRevenue,
  },
};

/** Request-carrying calls only; `init` carries the API key. */
export const simulation = [
  'call:amplitude.track',
  'call:amplitude.identify',
  'call:amplitude.revenue',
  'call:amplitude.setGroup',
  'call:amplitude.groupIdentify',
];
